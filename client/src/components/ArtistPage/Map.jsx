import { GoogleMap, useLoadScript, MarkerF } from "@react-google-maps/api";

import { useT } from "../../i18n";
const mapsOptions = { googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_KEY };

// Takes raw coordinates instead of a concert: Last Concert (setlist.fm, coords under
// venue.city.coords) and Next Concert (Ticketmaster, coords under venue.location) don't
// share a shape, so each caller pulls its own pair out and this stays pure display.
// Maps Embed and not the JS map: one pin needs no interaction, and Embed is free with no
// cap, while every JS map load spends the 10,000-a-month free tier shared with TourMap.
// `zoom` is Google's: 12 frames a city around a venue, a shop wants its street (15).
// `query` (name and address) pins the place itself instead of a bare coordinate, so the map
// shows its card and "View larger map" opens it, not a dropped pin a few metres off.
export default function Map({ latitude, longitude, zoom = 12, query }) {
  const t = useT();
  const lat = parseFloat(latitude);
  const lng = parseFloat(longitude);
  if (!lat || !lng) return null;

  // Sem chave do Google (dev sem .env, chave revogada), o embed do OpenStreetMap: sem chave
  // nem SDK, com a atribuição dentro do próprio iframe. Caixa de ~0,1° ≈ o zoom 12 do Google.
  const src = mapsOptions.googleMapsApiKey
    ? `https://www.google.com/maps/embed/v1/place?key=${mapsOptions.googleMapsApiKey}&q=${query ? encodeURIComponent(query) : `${lat},${lng}`}&center=${lat},${lng}&zoom=${zoom}`
    : `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.1},${lat - 0.06},${lng + 0.1},${lat + 0.06}&layer=mapnik&marker=${lat},${lng}`;
  return (
    <iframe
      title={t("Map")}
      src={src}
      className="map-dark w-full h-full border-0"
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}

// Tour Statistics: many points instead of one. Past shows are solid red, upcoming ones
// hollow, and the map frames all of them instead of a fixed zoom.
export function TourMap({ points, onSelect }) {
  const t = useT();
  const { isLoaded } = useLoadScript(mapsOptions);

  if (!points.length) return null;
  if (!isLoaded) {
    return <div className="flex items-center justify-center h-full">{t("Loading…")}</div>;
  }

  const fit = (map) => {
    const bounds = new window.google.maps.LatLngBounds();
    points.forEach((point) => bounds.extend(point));
    map.fitBounds(bounds, 32);
    // One show (or one city) would otherwise zoom to street level.
    if (points.length === 1) map.setZoom(10);
  };

  return (
    <GoogleMap
      key={points.length}
      onLoad={fit}
      mapContainerClassName="map-dark w-full h-full"
      options={{ streetViewControl: false, mapTypeControl: false }}
    >
      {points.map((point, i) => (
        <MarkerF
          key={i}
          position={point}
          title={point.label}
          onClick={onSelect ? () => onSelect(point) : undefined}
          icon={{
            path: window.google.maps.SymbolPath.CIRCLE,
            scale: 6,
            fillColor: "#DC2626",
            fillOpacity: point.upcoming ? 0 : 1,
            strokeColor: "#DC2626",
            strokeWeight: 2,
          }}
        />
      ))}
    </GoogleMap>
  );
}
