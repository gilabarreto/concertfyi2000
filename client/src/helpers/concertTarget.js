import { getPastConcertsByArtist } from "./selectors.js";

const normalize = (name = "") =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");

// Ticketmaster IDs are not MusicBrainz IDs: an artist without past shows needs
// an artist-only route, with the name in the URL so refresh and sharing work.
export function getArtistOverviewTarget(artistId, artistName, eventId) {
  if (!artistId || !artistName) return null;
  const params = new URLSearchParams({ name: artistName });
  if (eventId) params.set("next", eventId);
  return {
    pathname: `/artists/ticketmaster/${encodeURIComponent(artistId)}`,
    search: `?${params}`,
  };
}

// Homônimos (Trooper canadense e Trooper romena): fica o que já tocou no país do show clicado.
// Os dois ou nenhum, null: melhor a página só da Ticketmaster que o artista errado.
export function getConcertTarget(shows = [], artistName, eventId, countryCode) {
  if (!artistName || !eventId) return null;
  const matches = shows.filter(
    (show) => show.id && show.artist?.mbid && normalize(show.artist.name) === normalize(artistName),
  );
  let artists = [...new Set(matches.map((show) => show.artist.mbid))];
  if (artists.length > 1 && countryCode)
    artists = artists.filter((mbid) =>
      matches.some(
        (show) => show.artist.mbid === mbid && show.venue?.city?.country?.code === countryCode,
      ),
    );
  if (artists.length !== 1) return null;
  const artistId = artists[0];
  const concert = getPastConcertsByArtist(matches, artistId)[0] || matches[0];
  return {
    pathname: `/artists/${artistId}/concerts/${concert.id}`,
    search: `?${new URLSearchParams({ next: eventId })}`,
  };
}
