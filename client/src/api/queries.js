import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  getSetlist,
  getSetlistById,
  getArtistSetlists,
  getTourSetlists,
  getVenueSetlists,
  getVenueDetails,
  getTicketmasterVenue,
  getVenueInfo,
  getVenueServices,
  getVenuePhotos,
  getVenueEvents,
  getCitySetlists,
  getRecentSetlists,
  getLocalEvents,
  getTicketmaster,
  searchCities,
  getLyrics,
  getYoutubeVideo,
  getArtistBackground,
  getArtistImages,
  getArtistAlbums,
  getArtistSpotify,
  getRecordShops,
  getRecordShopAbout,
} from "./api";
import { findTrackUri } from "../helpers/spotifyPlaylist";
import { artistKey } from "../helpers/selectors";
import { clearAccessToken } from "../helpers/spotifyAuth";

// Places content is retained only while displayed. `google` is the visitor's click
// (SPEC-google-on-click.md); without it the server answers from OpenStreetMap alone.
export const useVenueServices = (identity, enabled, google) =>
  useQuery({
    queryKey: ["venue-services", identity, google],
    queryFn: () => getVenueServices(identity, google),
    enabled: !!enabled && !!identity?.name && identity.lat != null && identity.long != null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

export const useVenuePhotos = (identity, enabled, offset, limit) =>
  useQuery({
    queryKey: ["venue-photos", identity, offset, limit],
    queryFn: () => getVenuePhotos(identity, offset, limit),
    enabled: !!enabled && !!identity?.name && identity.lat != null && identity.long != null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });

export const useArtistImages = (mbid) =>
  useQuery({
    queryKey: ["artist-images", mbid],
    queryFn: () => getArtistImages(mbid),
    enabled: !!mbid,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 7 * 24 * 60 * 60 * 1000,
    retry: false,
  });

// Discografia muda uma vez por ano; o servidor segura 24 h e aqui também.
export const useArtistAlbums = (mbid) =>
  useQuery({
    queryKey: ["artist-albums", mbid],
    queryFn: () => getArtistAlbums(mbid),
    enabled: !!mbid,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 7 * 24 * 60 * 60 * 1000,
    // Primeira visita a um artista ainda depende do MusicBrainz, que recusa às vezes (1 req/s
    // por IP); uma segunda tentativa depois da janela costuma passar.
    retry: 1,
    retryDelay: 2500,
  });

// Link do Spotify pelo MusicBrainz, só quando a Ticketmaster não traz um. Muda quase nunca.
export const useArtistSpotify = (mbid, enabled) =>
  useQuery({
    queryKey: ["artist-spotify", mbid],
    queryFn: () => getArtistSpotify(mbid),
    enabled: !!mbid && enabled,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 7 * 24 * 60 * 60 * 1000,
    retry: 1,
    retryDelay: 2500,
  });

// Song details don't change: cache for the session instead of the 1s global gcTime,
// so reopening a song is instant (and saves YouTube API quota). "Not found" is a normal answer, no retry.
const songCache = { staleTime: Infinity, gcTime: 30 * 60 * 1000, retry: false };

export const useLyrics = (artist, song) => {
  return useQuery({
    queryKey: ["lyrics", artist, song],
    queryFn: () => getLyrics(artist, song).then((res) => res.lyrics || ""),
    ...songCache,
  });
};

export const useYoutubeVideo = (artist, song) => {
  return useQuery({
    queryKey: ["youtube", artist, song],
    queryFn: () => getYoutubeVideo(artist, song).then((res) => res.videoId || ""),
    ...songCache,
  });
};

export const useSpotifyTrack = (artist, song, token) => {
  return useQuery({
    queryKey: ["spotify-track", artist, song, token],
    queryFn: () =>
      findTrackUri(token, artist, song).catch((err) => {
        if (err.status === 401) clearAccessToken(); // expired token
        throw err;
      }),
    enabled: !!token,
    ...songCache,
  });
};

export const useCitySearch = (query) => {
  return useQuery({
    queryKey: ["city-search", query],
    queryFn: () =>
      searchCities(query).then((res) =>
        res.features.map(({ properties: p, geometry }) => ({
          id: `${p.osm_type}${p.osm_id}`,
          city: p.name,
          state: p.state,
          country: p.country,
          countryCode: p.countrycode,
          lat: geometry.coordinates[1],
          lon: geometry.coordinates[0],
        })),
      ),
    enabled: query.length >= 2,
    staleTime: 24 * 60 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
};

export const useSetlistById = (id) => {
  return useQuery({
    queryKey: ["setlist", id],
    queryFn: () => getSetlistById(id),
    enabled: !!id,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
};

// Search by name is for finding artists; once the page knows the mbid, this is the exact list.
export const useArtistSetlists = (mbid) => {
  return useQuery({
    queryKey: ["artist-setlists", mbid],
    queryFn: () => getArtistSetlists(mbid),
    enabled: !!mbid,
    staleTime: 10 * 60 * 1000,
  });
};

// A tour's past only grows by a show every few days, and the route spends up to 5 calls.
export const useTourSetlists = (artistMbid, tourName) => {
  return useQuery({
    queryKey: ["tour-setlists", artistMbid, tourName],
    queryFn: () => getTourSetlists(artistMbid, tourName),
    enabled: !!artistMbid && !!tourName,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
};

// Venue page: up to 3 setlist.fm calls, so hold it like the tour.
export const useVenueSetlists = (venueId) => {
  return useQuery({
    queryKey: ["venue-setlists", venueId],
    queryFn: () => getVenueSetlists(venueId),
    enabled: !!venueId,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
};

export const useVenueEvents = (name, lat, long) => {
  return useQuery({
    queryKey: ["venue-events", name, lat, long],
    queryFn: () => getVenueEvents(name, lat, long),
    enabled: !!name && lat != null && long != null,
    staleTime: 10 * 60 * 1000,
  });
};

export const useVenueDetails = (venueId, enabled) =>
  useQuery({
    queryKey: ["venue-details", venueId],
    queryFn: () => getVenueDetails(venueId),
    enabled: !!venueId && enabled,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });

export const useTicketmasterVenue = (venueId) =>
  useQuery({
    queryKey: ["ticketmaster-venue", venueId],
    queryFn: () => getTicketmasterVenue(venueId),
    enabled: !!venueId,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });

export const useVenueInfo = (name, lat, long) =>
  useQuery({
    queryKey: ["venue-info", name, lat, long],
    queryFn: () => getVenueInfo(name, lat, long),
    enabled: !!name && lat != null && long != null,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });

// My City page: up to 3 setlist.fm calls, held like the tour and the venue.
export const useCitySetlists = (cityName, countryCode, year) => {
  return useQuery({
    queryKey: ["city-setlists", cityName, countryCode, year],
    queryFn: () => getCitySetlists(cityName, countryCode, year),
    enabled: !!cityName,
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });
};

// The server already holds this for 30 min; same here so Home doesn't ask again on every visit.
export const useRecentSetlists = (cityName, countryCode) => {
  return useQuery({
    queryKey: ["recent-setlists", cityName, countryCode],
    queryFn: () => getRecentSetlists(cityName, countryCode),
    enabled: !!cityName,
    staleTime: 30 * 60 * 1000,
  });
};

export const useSetlistSearch = (artistName) => {
  return useQuery({
    queryKey: ["setlist-search", artistName],
    queryFn: () => getSetlist(artistName),
    enabled: !!artistName,
    staleTime: 10 * 60 * 1000,
  });
};

export const useLocalEvents = (lat, long) => {
  return useQuery({
    queryKey: ["local-events", lat, long],
    queryFn: () => getLocalEvents(lat, long),
    enabled: !!lat && !!long,
    staleTime: 5 * 60 * 1000,
  });
};

// Keep Wikipedia summaries cached while navigating between concerts of the same artist.
export const useArtistBackground = (artist) => {
  return useQuery({
    queryKey: ["artist-wikipedia", artist],
    // Banda solo sem página própria ("Gene Simmons Band"): a página do líder.
    // ponytail: só "X Band" e "X and His Band"; outros projetos solo ficam sem bio.
    queryFn: async () => {
      const page = await getArtistBackground(artist);
      const leader = artist.match(/^(.+?)(\s+(and|&)\s+(his|her|their))?\s+band$/i)?.[1];
      if (page?.extract || !leader?.includes(" ")) return page;
      return getArtistBackground(leader);
    },
    enabled: !!artist,
    ...songCache,
  });
};

export const useTicketmasterSearch = (artistName) => {
  return useQuery({
    queryKey: ["ticketmaster-search", artistName],
    queryFn: () => getTicketmaster(artistName),
    enabled: !!artistName,
    staleTime: 0,
  });
};

// As duas APIs se juntam pelo nome do artista e nenhuma delas é obrigatória: a página existe
// só com o setlist, e existe só com o Ticketmaster. Por isso cada uma engole o próprio erro e
// devolve vazio — nunca rejeita. A busca por nome do setlist.fm é aproximada e às vezes não
// traz o artista ("Choir! Choir! Choir!" volta Choir Boy, Pub Choir…): aí vale o mbid que a
// Ticketmaster dá para o mesmo nome. Usada também pelo ViewConcertButton (mesma queryKey).
export async function fetchArtistData(artistName) {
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

export const useArtistData = (artistName) => {
  return useQuery({
    queryKey: ["artist-data", artistName],
    queryFn: () => fetchArtistData(artistName),
    enabled: !!artistName,
    staleTime: 10 * 60 * 1000,
    retry: 2,
  });
};

// Lojas de discos do Overture (D1): muda uma vez por mês, então um dia de cache.
export const useRecordShops = (lat, long) =>
  useQuery({
    queryKey: ["record-shops", lat, long],
    queryFn: () => getRecordShops(lat, long),
    // Só loja com site (é para lá que tudo leva). O servidor já filtra, mas uma resposta velha
    // no cache do navegador (antes de d37ff19 vinha loja sem site) derrubava a Home.
    select: (data) => ({ shops: (data?.shops || []).filter((shop) => shop?.website) }),
    enabled: lat != null && long != null,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });

// About da loja, lido do site dela só quando a janela da loja abre.
export const useRecordShopAbout = (shop, enabled) =>
  useQuery({
    queryKey: ["record-shop-about", shop?.id],
    queryFn: () => getRecordShopAbout(shop.id, shop.lat, shop.long),
    enabled: !!shop && enabled,
    staleTime: 24 * 60 * 60 * 1000,
    retry: false,
  });
