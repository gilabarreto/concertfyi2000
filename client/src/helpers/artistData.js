import { artistKey } from "./selectors.js";

// Fica fora de queries.js para a auditoria semanal rodar exatamente esta lógica em Node.
// As duas APIs se juntam pelo nome do artista e nenhuma delas é obrigatória: a página existe
// só com o setlist, e existe só com o Ticketmaster. Por isso cada uma engole o próprio erro e
// devolve vazio — nunca rejeita. A busca por nome do setlist.fm é aproximada e às vezes não
// traz o artista ("Choir! Choir! Choir!" volta Choir Boy, Pub Choir…): aí vale o mbid que a
// Ticketmaster dá para o mesmo nome.
// `api`: as chamadas do app (api.js) ou, na auditoria (scripts/artist-audit.mjs), fetch puro.
export async function loadArtistData(
  artistName,
  { getSetlist, getTicketmaster, getArtistSetlists },
) {
  const [setlistRes, ticketmasterRes] = await Promise.all([
    getSetlist(artistName).catch((err) => {
      console.error("Erro no setlist:", err);
      return { setlist: [] };
    }),
    getTicketmaster(artistName).catch((err) => {
      console.error("Erro no ticketmaster:", err);
      return { _embedded: {} };
    }),
  ]);
  let setlist = setlistRes?.setlist || [];
  // "X and His Band" não acha nada no setlist.fm, que guarda "X Band".
  const band = artistName.replace(/\s+(and|&)\s+(his|her|their)\s+band$/i, " Band");
  if (band !== artistName && !setlist.some((s) => artistKey(s.artist?.name) === artistKey(band)))
    setlist = (await getSetlist(band).catch(() => null))?.setlist || setlist;
  const ticketmaster = ticketmasterRes?._embedded || {};
  const mbid = missedMbid(artistName, setlist, ticketmaster);
  if (!mbid) return { setlist, ticketmaster };
  const exact = (await getArtistSetlists(mbid).catch(() => null))?.setlist;
  return { setlist: exact || setlist, ticketmaster };
}

// O mbid que a Ticketmaster dá ao nome buscado, quando a busca do setlist.fm não trouxe ninguém
// com esse nome. Senão, undefined.
export function missedMbid(artistName, setlist = [], ticketmaster = {}) {
  if (setlist.some((show) => artistKey(show.artist?.name) === artistKey(artistName)))
    return undefined;
  return ticketmaster.attractions?.find((a) => artistKey(a.name) === artistKey(artistName))
    ?.externalLinks?.musicbrainz?.[0]?.id;
}

// "Gene Simmons Band" e "Gene Simmons and His Band" → "Gene Simmons": a página da Wikipedia do
// líder, quando a banda não tem a sua. Nome de uma palavra só ("The Band") não conta.
// ponytail: só "X Band" e "X and His Band"; outros projetos solo ficam sem bio.
export function bandLeader(name = "") {
  const leader = name.match(/^(.+?)(\s+(and|&)\s+(his|her|their))?\s+band$/i)?.[1];
  return leader?.includes(" ") ? leader : undefined;
}
