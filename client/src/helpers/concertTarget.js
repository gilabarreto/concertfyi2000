import { artistKey, getPastConcertsByArtist, sameArtistName } from "./selectors.js";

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

// `event`: o show da Ticketmaster clicado. Dele saem o país e o mbid da atração.
// Mesmo mbid é o mesmo artista com outro nome ("REVISITED - The ABBA Tribute" na Ticketmaster,
// "ABBA Revisited" no setlist.fm). Homônimos (Trooper canadense e Trooper romena): fica o que
// já tocou no país do show. Os dois ou nenhum, null: melhor a página só da Ticketmaster que o
// artista errado.
export function getConcertTarget(shows = [], artistName, eventId, event) {
  if (!artistName || !eventId) return null;
  const countryCode = event?._embedded?.venues?.[0]?.country?.countryCode;
  const tmMbid = event?._embedded?.attractions
    ?.find((a) => sameArtistName(a.name, artistName))
    ?.externalLinks?.musicbrainz?.[0]?.id?.toLowerCase();
  const matches = shows.filter(
    (show) =>
      show.id &&
      show.artist?.mbid &&
      (artistKey(show.artist.name) === artistKey(artistName) ||
        show.artist.mbid.toLowerCase() === tmMbid),
  );
  let artists = [...new Set(matches.map((show) => show.artist.mbid))];
  if (artists.length > 1 && tmMbid && artists.some((mbid) => mbid.toLowerCase() === tmMbid))
    artists = artists.filter((mbid) => mbid.toLowerCase() === tmMbid);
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
