// Auditoria dos artistas: roda o join do app (Ticketmaster × setlist.fm) para quem tem show nas
// cidades abaixo e lista as páginas que sairiam incompletas. Usa a API de produção, sem chave.
// Uso: node --no-warnings scripts/artist-audit.mjs [máximo de artistas, padrão 60]
// Roda toda segunda no weekly-checks.yml; à mão, ~6 s por artista (limite de 60 req/min da API).
// Sai com código 1 quando há BUG (o weekly-checks.yml abre issue); SUSPEITA só entra no relatório.
import { appendFileSync } from "node:fs";
import {
  loadArtistData,
  bandLeader,
} from "../client/src/helpers/artistData.js";
import { getConcertTarget } from "../client/src/helpers/concertTarget.js";
import {
  artistKey,
  fixTicketmasterMbid,
  getArtistAttraction,
  getUpcomingConcertsByArtist,
} from "../client/src/helpers/selectors.js";

const BASE = process.env.API_BASE || "https://api.concertfyi.com";
const LIMIT = Number(process.argv[2]) || 60;
// Cidades com muito show na Ticketmaster: EUA, Canadá, Reino Unido, Austrália.
const CITIES = [
  ["Toronto", 43.65, -79.38],
  ["Calgary", 51.04, -114.07],
  ["Vancouver", 49.28, -123.12],
  ["New York", 40.71, -74.0],
  ["Los Angeles", 34.05, -118.24],
  ["Chicago", 41.88, -87.63],
  ["Nashville", 36.16, -86.78],
  ["London", 51.51, -0.13],
  ["Melbourne", -37.81, 144.96],
];

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Falha de rede ou 429/5xx no artista atual: o resultado dele não vale (loadArtistData engole
// erro e devolve vazio, o que pareceria bug). 404 é resposta: o setlist.fm não achou.
let failed = false;
console.error = () => {}; // o log de erro do loadArtistData; a falha já fica em `failed`
async function get(path, params = {}) {
  await pause(1100); // a API limita a 60 chamadas por minuto por IP (server/app.js)
  const response = await fetch(
    `${BASE}/api${path}?${new URLSearchParams(params)}`,
    {
      signal: AbortSignal.timeout(30000),
    },
  ).catch((error) => {
    failed = true;
    throw error;
  });
  if (!response.ok && response.status !== 404) failed = true;
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}
const api = {
  getSetlist: (artistName) => get("/setlist/search", { artistName }),
  getTicketmaster: (keyword) => get("/ticketmaster/suggest", { keyword }),
  getArtistSetlists: (mbid) =>
    get(`/setlist/artist/${encodeURIComponent(mbid)}`),
};
const wikipedia = (artist) =>
  get("/wikipedia", { artist }).then(
    (page) => !!page.extract,
    () => false,
  );

// Um show por artista: o primeiro com atração, de cidade em cidade.
const artists = new Map();
for (const [, lat, long] of CITIES) {
  const events = await get("/ticketmaster/events", { lat, long })
    .then((data) => data._embedded?.events || [])
    .catch(() => []);
  for (const event of events) {
    const attraction = event._embedded?.attractions?.[0];
    if (attraction?.name && !artists.has(attraction.id))
      artists.set(attraction.id, event);
  }
}

const found = { BUG: [], SUSPEITA: [], OK: 0, "SEM SETLIST": 0 };
// Amostra diferente a cada rodada: com o tempo cobre todos, não só os primeiros de Toronto.
const sample = [...artists.values()]
  .sort(() => Math.random() - 0.5)
  .slice(0, LIMIT);
for (const event of sample) {
  const attraction = event._embedded.attractions[0];
  const name = attraction.name;
  const country = event._embedded?.venues?.[0]?.country?.countryCode;
  const report = (kind, text) =>
    failed
      ? found.SUSPEITA.push(
          `- **${name}** (${country}): não deu para conferir (API falhou)`,
        )
      : found[kind].push(`- **${name}** (${country}): ${text}`);
  failed = false;
  try {
    const data = await loadArtistData(name, api);
    // Como o ViewConcertButton: o show clicado e a atração dele entram nos dados da Ticketmaster.
    data.ticketmaster = {
      ...data.ticketmaster,
      attractions: [...(data.ticketmaster.attractions || []), attraction],
      events: [
        event,
        ...(data.ticketmaster.events || []).filter(
          (item) => item.id !== event.id,
        ),
      ],
    };
    const target = getConcertTarget(data.setlist, name, event.id, event);
    if (!target) {
      const tmMbid = attraction.externalLinks?.musicbrainz?.[0]?.id;
      const byMbid =
        tmMbid && (await api.getArtistSetlists(tmMbid).catch(() => null));
      const same = new Set(
        data.setlist
          .filter((show) => artistKey(show.artist?.name) === artistKey(name))
          .map((show) => show.artist.mbid),
      );
      const near = [...new Set(data.setlist.map((show) => show.artist?.name))]
        .filter((other) =>
          artistKey(other).includes(artistKey(name).slice(0, 6)),
        )
        .slice(0, 3);
      if (byMbid?.setlist?.length)
        report(
          "BUG",
          `setlist.fm tem ${byMbid.total} shows pelo mbid da Ticketmaster, sem página`,
        );
      else if (same.size > 1)
        report(
          "SUSPEITA",
          `${same.size} homônimos no setlist.fm, nenhum no país do show`,
        );
      else if (near.length)
        report("SUSPEITA", `setlist.fm tem nome parecido: ${near.join(", ")}`);
      else if (failed) report("SUSPEITA", "");
      else found["SEM SETLIST"] += 1;
      continue;
    }
    const mbid = target.pathname.split("/")[2];
    const shows =
      (await api.getArtistSetlists(mbid).catch(() => null))?.setlist ||
      data.setlist;
    const artist = shows.find((show) => show.artist?.mbid === mbid)?.artist;
    const ticketmaster = fixTicketmasterMbid(data.ticketmaster, artist, shows);
    const problems = [];
    // Show futuro e não cancelado desta atração: o que a página deveria listar.
    const today = new Date().toLocaleDateString("en-CA");
    const expected = (data.ticketmaster.events || []).some(
      (item) =>
        item._embedded?.attractions?.some((a) => a.id === attraction.id) &&
        item.dates?.status?.code !== "cancelled" &&
        item.dates?.start?.localDate >= today,
    );
    if (
      expected &&
      !getUpcomingConcertsByArtist(ticketmaster.events, artist).length
    )
      problems.push("página sem próximos shows (a Ticketmaster tem)");
    if (!getArtistAttraction(ticketmaster, artist))
      problems.push("sem foto/redes da Ticketmaster");
    if (problems.length) report("BUG", problems.join("; "));
    else if (
      !(await wikipedia(artist.name)) &&
      !(bandLeader(artist.name) && (await wikipedia(bandLeader(artist.name))))
    )
      report("SUSPEITA", `sem Wikipedia para "${artist.name}"`);
    else if (failed) report("SUSPEITA", "");
    else found.OK += 1;
  } catch (error) {
    report("SUSPEITA", `não deu para conferir (${error.message})`);
  }
}

const total = Math.min(LIMIT, artists.size);
const summary = [
  `## Auditoria de artistas — ${total} de ${artists.size} com show em ${CITIES.length} cidades`,
  "",
  `OK: ${found.OK} · sem setlist (artista novo ou pequeno): ${found["SEM SETLIST"]} · ` +
    `suspeitas: ${found.SUSPEITA.length} · bugs: ${found.BUG.length}`,
  "",
  "### BUG",
  ...(found.BUG.length ? found.BUG : ["nenhum"]),
  "",
  "### SUSPEITA",
  ...(found.SUSPEITA.length ? found.SUSPEITA : ["nenhuma"]),
].join("\n");
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
process.exitCode = found.BUG.length ? 1 : 0;
