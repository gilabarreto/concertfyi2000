import { loadArtistData } from "../client/src/helpers/artistData.js";
import { getConcertTarget } from "../client/src/helpers/concertTarget.js";
import { isArtist, artistKey } from "../client/src/helpers/selectors.js";
const BASE = "https://api.concertfyi.com";
const get = async (p, q = {}) => { await new Promise(r => setTimeout(r, 1100)); const r = await fetch(`${BASE}/api${p}?${new URLSearchParams(q)}`); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); };
const api = { getSetlist: n => get("/setlist/search", { artistName: n }), getTicketmaster: k => get("/ticketmaster/suggest", { keyword: k }), getArtistSetlists: m => get(`/setlist/artist/${m}`) };
for (const name of ["Mach-Hommy", "Lower Definition"]) {
  console.log("\n=====", name);
  const d = await loadArtistData(name, api);
  const tm = d.ticketmaster;
  console.log("TM attractions:", JSON.stringify((tm.attractions||[]).map(a => [a.name, a.id, a.externalLinks?.musicbrainz?.[0]?.id ?? null])));
  console.log("TM events:", JSON.stringify((tm.events||[]).slice(0,8).map(e => [e.id, e.dates?.start?.localDate, e._embedded?.venues?.[0]?.country?.countryCode, (e._embedded?.attractions||[]).map(a=>[a.name,a.id,a.externalLinks?.musicbrainz?.[0]?.id??null])])));
  const arts = {}; for (const s of d.setlist) { const k = s.artist?.mbid; arts[k] ??= { name: s.artist?.name, n: 0, c: new Set() }; arts[k].n++; arts[k].c.add(s.venue?.city?.country?.code); }
  console.log("setlist artists:", JSON.stringify(Object.entries(arts).map(([m,v]) => [v.name, m, v.n, [...v.c]])));
  const ev = (tm.events||[]).find(e => (e._embedded?.attractions||[]).some(a => artistKey(a.name) === artistKey(name)));
  if (ev) { const t = getConcertTarget(d.setlist, name, ev.id, ev); console.log("target:", t?.pathname);
    const mbid = t?.pathname?.split("/")[2]; if (mbid) { const shows = (await api.getArtistSetlists(mbid).catch(e => ({ err: e.message }))); console.log("by mbid:", shows.err || JSON.stringify([shows.total, [...new Set((shows.setlist||[]).map(s=>s.artist?.name))], [...new Set((shows.setlist||[]).map(s=>s.venue?.city?.country?.code))]]));
      for (const a of tm.attractions||[]) console.log("isArtist", a.name, isArtist(a, { name: (shows.setlist||[])[0]?.artist?.name, mbid })); } }
}
