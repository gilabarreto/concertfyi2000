import { useState } from "react";
import { useArtistAlbums, useRecordShops } from "../../api/queries";
import { useCurrentCity } from "../../hooks/useCurrentCity";
import VendorPopup from "./VendorPopup";
import CardTitle from "./CardTitle";
import Icon from "../Icon";
import { faCompactDisc } from "@fortawesome/free-solid-svg-icons/faCompactDisc";

import { useT } from "../../i18n";
// Tag de afiliado da Amazon Associates Canadá (só vale na amazon.ca). Sem ela o link funciona igual, só não comissiona.
const AMAZON_TAG = "";

// Link de busca, não de produto: link direto para um ASIN precisa da Product Advertising
// API, que a Amazon só libera depois das primeiras vendas qualificadas. A busca já cai
// na página do disco e vale a comissão de qualquer compra na sessão.
const amazonSearchUrl = (artist, title) => {
  const url = new URL("https://www.amazon.ca/s");
  url.searchParams.set("k", `${artist} ${title}`);
  url.searchParams.set("i", "popular");
  if (AMAZON_TAG) url.searchParams.set("tag", AMAZON_TAG);
  return url.href;
};

const host = (url) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};

// Nenhuma fonte diz se a loja tem o disco (o Discogs não acha vendedor por cidade, ver
// SUGESTOES): o tile leva ao site da loja, como o "Check price" de ingressos e hotéis.
// Sem site, ao Google Maps, que mostra telefone e horário.
function buyOptions(shops, artist, album, city, t) {
  const maps = (query) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  const local = shops.slice(0, 3).map((shop) => ({
    name: shop.name,
    domain: host(shop.website) || "maps.google.com",
    href: shop.website || maps([shop.name, shop.address].filter(Boolean).join(", ")),
    subtitle: t("Check availability"),
  }));
  if (!local.length && city)
    local.push({
      name: t("Record shops"),
      domain: "maps.google.com",
      href: maps(`record store ${city}`),
      subtitle: t("Find nearby"),
    });
  return [
    ...local,
    {
      name: "Amazon",
      domain: "amazon.ca",
      href: amazonSearchUrl(artist, album.title),
      rel: "sponsored noopener noreferrer",
      subtitle: t("Check price"),
    },
  ];
}

export default function Albums({ artistId, artist, className = "" }) {
  const t = useT();
  const { data } = useArtistAlbums(artistId);
  const { city, lat, long } = useCurrentCity();
  const shops = useRecordShops(lat, long).data?.shops || [];
  // Capa que o Cover Art Archive não tem: um disco cinza no lugar, em vez de um quadrado
  // quebrado — o álbum continua na lista, com o link.
  const [missing, setMissing] = useState([]);
  const albums = data?.albums || [];

  if (!albums.length) return null;

  return (
    <div className={`space-y-2 ${className}`}>
      <CardTitle>{t("Keep Listening")}</CardTitle>
      {/* Exigência do Operating Agreement da Amazon Associates: aviso visível junto aos links. */}
      <p className="text-center text-sm text-zinc-500">
        {t("As an Amazon Associate, ConcertFYI earns from qualifying purchases.")}
      </p>
      {/* Flex em vez de grid: fileira incompleta (artista com 4 ou 5 discos) fica no centro. */}
      <ul className="flex flex-wrap justify-center gap-3">
        {albums.map((album) => (
          <li key={album.id} className="w-[calc((100%-1.5rem)/3)] lg:w-[calc((100%-3.75rem)/6)]">
            <VendorPopup
              icon={faCompactDisc}
              title={t("Buy {album}", { album: album.title })}
              vendors={buyOptions(shops, artist, album, city, t)}
              trigger={(open) => (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={open}
                  title={t("Buy {album}", { album: album.title })}
                  className="group block w-full space-y-1 text-center"
                >
                  {missing.includes(album.id) ? (
                    <span
                      aria-hidden="true"
                      className="flex aspect-square w-full items-center justify-center rounded-md bg-zinc-200 text-4xl text-zinc-400 transition-opacity group-hover:opacity-80"
                    >
                      <Icon icon={faCompactDisc} />
                    </span>
                  ) : (
                    <img
                      src={`https://coverartarchive.org/release-group/${album.id}/front-250`}
                      alt={`${album.title} cover`}
                      loading="lazy"
                      onError={() => setMissing((ids) => [...ids, album.id])}
                      className="aspect-square w-full rounded-md object-cover bg-zinc-100 transition-opacity group-hover:opacity-80"
                    />
                  )}
                  <span className="line-clamp-2 text-balance text-sm group-hover:text-red-800">
                    {album.title}
                  </span>
                  <span className="block text-sm font-semibold group-hover:text-red-800">
                    {album.year}
                  </span>
                </button>
              )}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
