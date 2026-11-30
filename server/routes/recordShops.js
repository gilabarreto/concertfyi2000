const { request } = require("../http");
const { createStore } = require("../store");
const { recordShops, SOCIAL } = require("../overture");
const { nearby, normalize } = require("../venueIdentity");
const { createSiteAbout, createSiteCheck } = require("../venueSite");

// Lojas de discos perto da cidade da Home: Overture Maps do D1, cada uma conferida antes de
// aparecer. O site do Overture é lido uma vez (venueSite.js:createSiteCheck): morto, vendido,
// estacionado ou de loja de instrumento, não vale. Sem site que valha, procura no OpenStreetMap
// (Nominatim) e depois no Google, e confere o achado do mesmo jeito. O veredito fica 30 dias no
// D1 (7 quando não achou nada). Ler os sites é em paralelo; as buscas são poucas por visita
// (Nominatim pede 1 req/s; Google tem teto diário), então uma cidade nova se completa em visitas.
const TTL = 30 * 24 * 60 * 60;
const MISS_TTL = 7 * 24 * 60 * 60;
const KEY = "shop-check2:"; // trocou o veredito ou a regra: troque o prefixo

// O título e a descrição do site têm que falar de disco: domínio vencido revendido (cassino,
// notícia, loja de outra coisa) e locadora não falam. Loja de instrumento fala de disco às vezes
// ("Music Store"), então quem fala de aula/instrumento só fica se falar de disco de fato (Sak's:
// "Music Lessons and Music Store" sai; Sloth: "Independent Record Store" fica). Site sem título
// não dá para julgar: vale. ponytail: palavras medidas em ~200 sites de EUA e Canadá (2026-11-30).
const NOT_RECORDS_SITE =
  /\b(lessons?|instruments?|guitars?|violins?|pianos?|drums?|repairs?|luthier|band ?instruments|music school|goalie)\b/i;
const RECORDS_SITE =
  /\b(records?|vinyles?|vinyls?|lps?|cds?|albums?|cassettes?|turntables?|disquaires?|disques?)\b/i;
const MUSIC_SHOP = /\bmusic (store|shop)s?\b/i;
// true: loja de disco; false: loja de outra coisa (instrumento); null: não fala de disco.
const sellsRecords = (text) => {
  if (!text) return true;
  if (RECORDS_SITE.test(text)) return true;
  if (NOT_RECORDS_SITE.test(text)) return false;
  return MUSIC_SHOP.test(text) ? true : null;
};
const NEW_PER_REQUEST = 2;
// Sites lidos por visita (2 chamadas cada: robots.txt e página). O Worker grátis faz no máximo
// 50 chamadas externas por requisição: 8 sites + 2 buscas e a conferência delas ficam em ~25.
const SITES_PER_REQUEST = 8;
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
  siteCheck = createSiteCheck(),
} = {}) {
  // Site que vale para a loja, ou null. Rede social não se lê (pede login): vale como está.
  async function usable(website) {
    if (!website) return null;
    if (SOCIAL.test(new globalThis.URL(website).hostname)) return website;
    const result = await siteCheck(website);
    const working = result.url || website;
    if (result.state === "ok") {
      const sells = sellsRecords(result.text);
      return sells ? working : sells; // null: o domínio pode ser de outro hoje, procura o site
    }
    return result.state === "unknown" ? working : null;
  }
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

  // Confere cada loja (veredito no D1). `budget`: quantas buscas novas no OSM/Google cabem.
  function checker(db, store, budget) {
    let lookups = 0;
    let reads = 0;
    let pending = false;
    let osmQueue = Promise.resolve();
    let osmCalls = 0;
    // Nominatim: uma por segundo, em fila, mesmo com as lojas conferidas em paralelo.
    const osm = (shop) => {
      const turn = osmQueue.then(async () => {
        if (osmCalls++) await pause(1000);
        return fromOsm(shop);
      });
      osmQueue = turn.catch(() => {});
      return turn;
    };
    const siteOf = async (shop) => {
      try {
        const found = await store.cached(
          `${KEY}${shop.id}`,
          (result) => (result.website ? TTL : MISS_TTL),
          async () => {
            if (reads++ >= SITES_PER_REQUEST) throw new Error("later");
            const own = await usable(shop.website);
            // Site que fala de instrumento: não é loja de disco, não adianta procurar outro.
            if (own !== null) return { website: own || null };
            if (lookups >= budget) throw new Error("later");
            lookups += 1;
            const fromMap = await osm(shop);
            if (fromMap && fromMap !== shop.website) {
              const ok = await usable(fromMap);
              if (ok !== null) return { website: ok || null };
            }
            if (!apiKey) return { website: null };
            // Teto do dia: sem guardar o "não achado", para o Google tentar amanhã.
            if (!(await googleAllowed(db))) throw new Error("later");
            const ok = await usable(await fromGoogle(shop));
            return { website: ok || null };
          },
        );
        return found.website;
      } catch {
        pending = true; // sem orçamento, site fora do ar ou fonte fora: tenta noutra visita
        return null;
      }
    };
    return { siteOf, pending: () => pending };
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
    const { siteOf } = checker(req.app?.locals?.db, store, 0);
    try {
      const shops = await recordShops(req.app?.locals?.db, { ...at, radius: 0.2 }, siteOf);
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
    const { siteOf, pending } = checker(db, store, NEW_PER_REQUEST);
    try {
      const shops = await recordShops(db, { lat, long }, siteOf);
      // Com buscas pendentes, a lista cresce na próxima visita: cache curto.
      res.set("Cache-Control", `public, max-age=${pending() ? 300 : 86400}`);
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
