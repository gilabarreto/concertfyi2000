const { nearby, normalize, venueNamesMatch, venueNamesOverlap } = require("./venueIdentity");

// Venues do Overture Maps guardadas no D1 (schema.sql, scripts/overture-venues.py): site,
// telefone e endereço de bar e casa pequena que o OSM não tem. Só EUA e Canadá por enquanto.
const SOURCE = "Overture Maps";
const URL = "https://overturemaps.org";
const LICENSE = [{ name: "CDLA-Permissive-2.0", url: "https://cdla.dev/permissive-2-0/" }];
// As categorias do Overture nos tipos que venueIdentity e o casamento frouxo entendem.
const TYPES = {
  music_venue: ["live_music_venue", "concert_hall"],
  stadium_arena: ["stadium", "arena"],
  theatre_venue: ["performing_arts_theater"],
  performing_arts_venue: ["performing_arts_theater"],
  event_venue: ["event_venue"],
  dance_club: ["night_club"],
  nightlife_venue: ["night_club"],
  comedy_club: ["event_venue"],
  bar: ["bar", "pub"],
  alcoholic_beverage_venue: ["bar", "pub"],
  brewery: ["bar"],
};

// scripts/overture-venues.py carrega a categoria inteira; o Overture não separa vinil de
// instrumento e locadora, então o que é claramente outra coisa sai pelo nome.
const SHOP = "music_and_dvd_store";
const SOCIAL = /(^|\.)(facebook|instagram)\.com$/;
const NOT_RECORDS =
  /guitar|violin|piano|drum|instrument|repair|luthier|music ?works|long ?(&|and) ?mcquade|sam ash|music go round|yamaha|st\.? john'?s music|music cent(re|er)|school|lesson|academy|studio|productions|\baxe\b|video|blockbuster|dvd rental|\bhmv\b|consult|films|entertainment/i;
// HMV fechou no Canadá e nos EUA (2017); o Overture ainda lista lojas que viraram Sunrise.
// A categoria também traz escritório de selo e distribuidora: nome de loja de disco vem antes.
const RECORDS = /record|vinyl|disc|rekkid|wax|groove|platter|\bcds?\b|hmv|sunrise|music|sound/i;

const field = (value) =>
  value ? { value, source: SOURCE, url: URL, attributions: LICENSE } : null;

// Uma leitura por faixa de latitude, todas na chave primária: só as linhas da caixa são lidas.
async function nearbyRows(db, lat, long, radius) {
  const dLat = radius / 111;
  const dLong = radius / (111 * Math.cos((lat * Math.PI) / 180));
  const bands = [];
  for (let band = Math.floor((lat - dLat) * 4); band <= Math.floor((lat + dLat) * 4); band++)
    bands.push(band);
  const { results } = await db
    .prepare(
      `SELECT * FROM venues WHERE band IN (${bands.map(() => "?").join(",")}) AND lon BETWEEN ? AND ? AND lat BETWEEN ? AND ?`,
    )
    .bind(...bands, long - dLong, long + dLong, lat - dLat, lat + dLat)
    .all();
  return results.filter((row) => nearby(lat, long, row.lat, row.lon, radius));
}

async function overtureVenue(db, { name, lat, long, radius }) {
  if (!db) return { status: "skipped", fields: {} };
  // Loja de discos mora na mesma tabela (recordShops), mas nunca é a venue de um show.
  const close = (await nearbyRows(db, lat, long, radius)).filter((row) => row.category !== SHOP);
  const types = (row) => TYPES[row.category] || [];
  const strict = close.filter((row) => venueNamesMatch(name, row.name, types(row)));
  const matches = strict.length
    ? strict
    : close.filter((row) => types(row).length && venueNamesOverlap(name, row.name));
  // O Overture junta fontes e às vezes traz o mesmo lugar duas vezes: mesmo nome conta como um,
  // e fica o que tem mais dados.
  if (new Set(matches.map((row) => normalize(row.name))).size !== 1)
    return { status: "not-found", fields: {} };
  const filled = (row) => [row.website, row.phone, row.address].filter(Boolean).length;
  const row = matches.sort((a, b) => filled(b) - filled(a))[0];
  return {
    status: "ok",
    location: { lat: row.lat, long: row.lon },
    fields: {
      address: field(row.address),
      website: field(/^https?:\/\//i.test(row.website || "") ? row.website : ""),
      phone: field(row.phone),
    },
  };
}

// Só loja com site oficial (é para lá que tudo leva), e uma por site ou nome: rede com várias
// filiais (Sunrise) aparece uma vez, a mais perto. `siteOf` confere cada loja e devolve o site
// que vale, ou null para deixá-la de fora (routes/recordShops.js); sem ele, vale o do Overture.
// Só as `limit` primeiras são conferidas: a lista não passa de 12 e cada uma custa uma leitura.
async function recordShops(
  db,
  { lat, long, radius = 25, limit = 20 },
  siteOf = async (row) => row.website,
) {
  if (!db) return [];
  const km = (row) =>
    Math.hypot(row.lat - lat, (row.lon - long) * Math.cos((lat * Math.PI) / 180)) * 111;
  const host = (url) => {
    try {
      return new globalThis.URL(url).hostname.replace(/^www\./, "");
    } catch {
      return null;
    }
  };
  const site = (url) => (/^https?:\/\//i.test(url || "") && host(url) ? url : null);
  // Uma por site ou nome, antes e depois da conferência (o site pode mudar nela).
  const once = () => {
    const seen = new Set();
    return (row) => {
      const keys = [normalize(row.name), host(row.website)].filter(Boolean);
      if (keys.some((key) => seen.has(key))) return false;
      keys.forEach((key) => seen.add(key));
      return true;
    };
  };
  const checked = (await nearbyRows(db, lat, long, radius))
    .filter((row) => row.category === SHOP && !NOT_RECORDS.test(row.name))
    .sort((a, b) => RECORDS.test(b.name) - RECORDS.test(a.name) || km(a) - km(b))
    .filter(once())
    .slice(0, limit);
  const sites = await Promise.all(
    checked.map((row) => siteOf({ ...row, website: site(row.website) })),
  );
  checked.forEach((row, i) => (row.website = site(sites[i])));
  return checked
    .filter((row) => row.website)
    .filter(once())
    .map((row) => ({
      id: row.id,
      name: row.name,
      lat: row.lat,
      long: row.lon,
      address: row.address,
      // A página inicial do site (sem lixo de sessão); rede social precisa do caminho da loja.
      website: SOCIAL.test(host(row.website))
        ? row.website
        : `${new globalThis.URL(row.website).origin}/`,
      phone: row.phone,
      km: Math.round(km(row) * 10) / 10,
    }));
}

module.exports = { overtureVenue, recordShops, SOCIAL };
