const { request } = require("../http");
const { createStore } = require("../store");

// Autocomplete de cidade do LocationSelector. Era o browser direto no Photon público
// (photon.komoot.io), que não tem SLA e segura quem pede muito: a lista ficava 21 s em
// "Searching…" até o erro (2026-12-08). Agora passa por aqui:
//
// - Geoapify primeiro: plano grátis com chave (3.000 créditos/dia, 5 req/s), uso comercial
//   com o link "Powered by Geoapify" que o LocationSelector mostra, e os termos deixam
//   guardar o resultado — daí o cache no D1. Mesma base OSM do Photon, mesmas cidades.
// - Photon como reserva, se a chave faltar ou o Geoapify falhar. O Nominatim não entra:
//   a política dele proíbe autocomplete.
//
// Cada fonte tem 4 s; o client espera 9 s e não refaz (retry: false em queries.js).
const TTL = 30 * 24 * 60 * 60;
const TIMEOUT_MS = 4000;
const LIMIT = 8;

const fromGeoapify = (results = []) =>
  results
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon))
    .map((r) => ({
      id: r.place_id || `${r.lat},${r.lon}`,
      // `name` é o lugar achado; `city` pode ser o município acima dele (uma vila vem com
      // name "Recife de João André" e city "Cafarnaum")
      city: r.name || r.city || r.address_line1,
      state: r.state || null,
      country: r.country || null,
      countryCode: r.country_code ? r.country_code.toUpperCase() : null,
      lat: r.lat,
      lon: r.lon,
    }))
    .filter((place) => place.city);

const fromPhoton = (features = []) =>
  features
    .filter((f) => f.geometry?.coordinates?.length === 2 && f.properties?.name)
    .map(({ properties: p, geometry }) => ({
      id: `${p.osm_type}${p.osm_id}`,
      city: p.name,
      state: p.state || null,
      country: p.country || null,
      countryCode: p.countrycode || null,
      lat: geometry.coordinates[1],
      lon: geometry.coordinates[0],
    }));

function createCitySearchHandler({
  fetchJson = request,
  memoryStore = createStore(),
  apiKey = () => process.env.GEOAPIFY_API_KEY,
} = {}) {
  const geoapify = async (text, key) => {
    const data = await fetchJson("https://api.geoapify.com/v1/geocode/autocomplete", {
      params: { text, type: "city", lang: "en", limit: LIMIT, format: "json", apiKey: key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!Array.isArray(data?.results)) throw new Error("Unexpected Geoapify response");
    return fromGeoapify(data.results);
  };

  const photon = async (text) => {
    const data = await fetchJson("https://photon.komoot.io/api/", {
      headers: { "User-Agent": "ConcertFYI/1.0 (https://concertfyi.com)" },
      params: { q: text, limit: LIMIT, lang: "en", layer: "city" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!Array.isArray(data?.features)) throw new Error("Unexpected Photon response");
    return fromPhoton(data.features);
  };

  // Motivo curto e sem segredo de cada fonte que falhou: vai no log e no corpo do 502, para
  // dar para diagnosticar abrindo o link no celular (2026-12-08, chave no Worker errado).
  const reasonOf = (error) =>
    error.name === "TimeoutError" ? "timeout" : String(error.status || error.message || "failed");

  const load = async (text) => {
    const reasons = {};
    const key = apiKey();
    if (key) {
      try {
        return await geoapify(text, key);
      } catch (error) {
        // a mensagem do http.js traz a URL sem a querystring, então a chave não vaza
        reasons.geoapify = reasonOf(error);
        console.error("city-search geoapify:", error.message);
      }
    } else reasons.geoapify = "no key";
    try {
      return await photon(text);
    } catch (error) {
      reasons.photon = reasonOf(error);
      throw Object.assign(new Error(JSON.stringify(reasons)), { reasons });
    }
  };

  return async (req, res) => {
    const text = String(req.query.q ?? "")
      .trim()
      .replace(/\s+/g, " ");
    if (text.length < 2 || text.length > 100)
      return res.status(400).json({ error: "Missing or invalid query" });

    const store = req.app?.locals?.store || memoryStore;
    try {
      // lista vazia não fica guardada: pode ser a fonte de reserva respondendo mal
      const places = await store.cached(`city:${text.toLowerCase()}`, TTL, () => load(text), {
        keep: (found) => found.length > 0,
      });
      res.set("Cache-Control", "public, max-age=86400");
      return res.json(places);
    } catch (error) {
      console.error("city-search:", error.message);
      return res.status(502).json({ error: "City search failed", reasons: error.reasons });
    }
  };
}

module.exports = createCitySearchHandler();
module.exports.createCitySearchHandler = createCitySearchHandler;
