const { request } = require("../http");
const { createStore } = require("../store");
const { recordShops } = require("../overture");
const { nearby, normalize } = require("../venueIdentity");
const { createSiteAbout } = require("../venueSite");

// Lojas de discos perto da cidade da Home: Overture Maps do D1. Loja que o Overture traz sem
// site é procurada no OpenStreetMap (Nominatim) e, se não estiver lá, no Google, e o achado
// fica 30 dias no D1. Poucas por visita (Nominatim pede 1 req/s; Google tem teto diário), então
// a lista de uma cidade nova se completa ao longo das visitas.
const TTL = 30 * 24 * 60 * 60;
const NEW_PER_REQUEST = 2;
// Text Search com websiteUri é SKU Enterprise: 1.000 grátis por mês. 30/dia fica abaixo.
const GOOGLE_PER_DAY = 30;
const UA = { "User-Agent": "ConcertFYI/1.0 (https://concertfyi.com)" };

// "Sloth Records" acha "Sloth Records Calgary" e vice-versa, "&" vale "and"; nome diferente não conta.
const sameName = (a, b) => {
  const bare = (name) => normalize((name || "").replace(/\b(and|the)\b/gi, ""));
  const [x, y] = [bare(a), bare(b)];
  return x.length > 2 && y.length > 2 && (x.includes(y) || y.includes(x));
};

function createRecordShopsHandler({
  fetchJson = request,
  apiKey = process.env.GOOGLE_PLACES_API_KEY,
  memoryStore = createStore(),
  memoryCounts = new Map(),
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  siteAbout = createSiteAbout(),
} = {}) {
  // Conta uma busca no Google hoje e diz se ainda cabe. No D1, um contador por dia na tabela store.
  async function googleAllowed(db) {
    const key = `google-shop-sites:${new Date().toISOString().slice(0, 10)}`;
    let count;
    if (db) {
      const row = await db
        .prepare(
          "INSERT INTO store (key, value, expires_at) VALUES (?, '1', ?) ON CONFLICT(key) DO UPDATE SET value = CAST(value AS INTEGER) + 1 RETURNING value",
        )
        .bind(key, Math.floor(Date.now() / 1000) + 2 * 24 * 60 * 60)
        .first();
      count = Number(row?.value);
    } else {
      count = (memoryCounts.get(key) || 0) + 1;
      memoryCounts.set(key, count);
    }
    return count <= GOOGLE_PER_DAY;
  }

  async function fromOsm(shop) {
    const d = 0.01; // ~1 km
    const results = await fetchJson("https://nominatim.openstreetmap.org/search", {
      headers: UA,
      params: {
        q: shop.name,
        format: "jsonv2",
        extratags: 1,
        limit: 5,
        bounded: 1,
        viewbox: [shop.lon - d, shop.lat + d, shop.lon + d, shop.lat - d].join(","),
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!Array.isArray(results)) throw new Error("Unexpected Nominatim response");
    const hit = results.find(
      (place) =>
        sameName(shop.name, place.name) &&
        (place.extratags?.website || place.extratags?.["contact:website"]),
    );
    return hit ? hit.extratags.website || hit.extratags["contact:website"] : null;
  }

  async function fromGoogle(shop) {
    const data = await fetchJson("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "places.displayName,places.location,places.websiteUri",
      },
      body: JSON.stringify({
        textQuery: shop.address ? `${shop.name}, ${shop.address}` : shop.name,
        languageCode: "en",
        locationBias: {
          circle: { center: { latitude: shop.lat, longitude: shop.lon }, radius: 500 },
        },
      }),
      signal: AbortSignal.timeout(7000),
    });
    const hit = (data?.places || []).find(
      (place) =>
        place.websiteUri &&
        sameName(shop.name, place.displayName?.text) &&
        nearby(shop.lat, shop.lon, place.location?.latitude, place.location?.longitude, 1),
    );
    return hit?.websiteUri || null;
  }

  const coords = (query) => {
    const lat = Number(query.lat);
    const long = Number(query.long);
    return query.lat == null ||
      query.long == null ||
      !Number.isFinite(lat) ||
      Math.abs(lat) > 90 ||
      !Number.isFinite(long) ||
      Math.abs(long) > 180
      ? null
      : { lat, long };
  };

  // About da loja, lido do site dela (venueSite.js, mesmas regras das venues) quando alguém abre
  // a janela da loja. O site vem do nosso banco, achado pelo id na coordenada da loja, nunca da
  // URL que o browser manda: o servidor não busca endereço escolhido por quem chama.
  async function about(req, res) {
    const at = coords(req.query);
    const id = String(req.query.id || "");
    if (!at || !id) return res.status(400).json({ error: "Missing or invalid shop" });
    const store = req.app?.locals?.store || memoryStore;
    const cachedSite = async (shop) => {
      try {
        return (
          await store.cached(`shop-site:${shop.id}`, TTL, async () => {
            throw new Error("not looked up yet");
          })
        ).website;
      } catch {
        return null;
      }
    };
    try {
      const shops = await recordShops(req.app?.locals?.db, { ...at, radius: 0.2 }, cachedSite);
      const shop = shops.find((item) => item.id === id);
      if (!shop) return res.status(404).json({ error: "Shop not found" });
      const text = await store.cached(`site-about:${shop.website}`, TTL, () =>
        siteAbout(shop.website),
      );
      res.set("Cache-Control", "public, max-age=86400");
      return res.json({
        about: text || null,
        source: new URL(shop.website).hostname.replace(/^www\./, ""),
      });
    } catch {
      return res.status(502).json({ error: "Shop details unavailable" });
    }
  }

  const list = async (req, res) => {
    const lat = Number(req.query.lat);
    const long = Number(req.query.long);
    if (
      req.query.lat == null ||
      req.query.long == null ||
      !Number.isFinite(lat) ||
      Math.abs(lat) > 90 ||
      !Number.isFinite(long) ||
      Math.abs(long) > 180
    )
      return res.status(400).json({ error: "Missing or invalid coordinates" });
    const db = req.app?.locals?.db;
    const store = req.app?.locals?.store || memoryStore;
    let lookups = 0;
    let pending = false;
    let osmCalled = false;
    const siteOf = async (shop) => {
      try {
        const found = await store.cached(`shop-site:${shop.id}`, TTL, async () => {
          if (lookups >= NEW_PER_REQUEST) throw new Error("later");
          lookups += 1;
          if (osmCalled) await pause(1000);
          osmCalled = true;
          const osm = await fromOsm(shop);
          if (osm || !apiKey) return { website: osm };
          // Teto do dia: sem guardar o "não achado", para o Google tentar amanhã.
          if (!(await googleAllowed(db))) throw new Error("later");
          return { website: await fromGoogle(shop) };
        });
        return found.website;
      } catch {
        pending = true; // sem orçamento ou fonte fora: tenta numa próxima visita
        return null;
      }
    };
    try {
      const shops = await recordShops(db, { lat, long }, siteOf);
      // Com buscas pendentes, a lista cresce na próxima visita: cache curto.
      res.set("Cache-Control", `public, max-age=${pending ? 300 : 86400}`);
      return res.json({ shops: shops.slice(0, 12) });
    } catch {
      return res.status(502).json({ error: "Record shops unavailable" });
    }
  };

  return { list, about };
}

const handlers = createRecordShopsHandler();
module.exports = handlers.list;
module.exports.about = handlers.about;
module.exports.createRecordShopsHandler = createRecordShopsHandler;
