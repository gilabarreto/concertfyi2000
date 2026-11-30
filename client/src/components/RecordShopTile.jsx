import { useId, useRef, useState } from "react";
import Icon from "./Icon";
import { faCompactDisc } from "@fortawesome/free-solid-svg-icons/faCompactDisc";
import { faGlobe } from "@fortawesome/free-solid-svg-icons/faGlobe";
import { faPhone } from "@fortawesome/free-solid-svg-icons/faPhone";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { useRecordShopAbout } from "../api/queries";
import Map from "./ArtistPage/Map";
import { useT } from "../i18n";

// Tile do Keep Listening da Home. Abre a loja numa janela com as linhas da página de venue
// (VenueInfo.jsx): About, endereço, telefone, site, e o mapa ao lado (embaixo no celular).
// O About vem do site da loja e o mapa só carrega, os dois, quando a janela abre.
export default function RecordShopTile({ shop }) {
  const t = useT();
  const dialogRef = useRef(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useRecordShopAbout(shop, open);
  const phone = String(shop.phone || "").replace(/[^\d+]/g, "");
  const row = "border-b border-zinc-300/50 py-2 break-words";
  const link = "text-red-600 hover:text-red-800";

  return (
    <li className="w-[calc((100%-1.5rem)/3)] lg:w-[calc((100%-3.75rem)/6)] min-w-0">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          dialogRef.current.showModal();
        }}
        className="group block w-full space-y-1 text-center"
      >
        <div className="aspect-square w-full rounded-md bg-zinc-100 flex items-center justify-center text-red-600 transition-opacity group-hover:opacity-80">
          <Icon icon={faCompactDisc} className="text-3xl" />
        </div>
        <span className="block line-clamp-2 text-balance text-sm group-hover:text-red-800">
          {shop.name}
        </span>
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md sm:max-w-3xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-lg bg-white p-6 text-left backdrop:bg-black/50"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const bounds = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < bounds.left ||
            event.clientX > bounds.right ||
            event.clientY < bounds.top ||
            event.clientY > bounds.bottom
          )
            dialogRef.current.close();
        }}
      >
        <h3 id={titleId} className="px-6 text-center text-xl font-bold">
          {shop.name}
        </h3>
        <button
          type="button"
          aria-label={t("Close {title}", { title: shop.name })}
          onClick={() => dialogRef.current.close()}
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded text-zinc-500 hover:text-red-600"
        >
          <Icon icon={faXmark} />
        </button>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <ol>
            <li className={`${row} text-zinc-700 leading-relaxed`}>
              <span className="font-semibold">{t("About:")}</span>&ensp;
              {data?.about || (isLoading ? t("Loading…") : t("No description available."))}
              {data?.about && (
                <span className="block mt-1 text-center text-xs text-zinc-500">
                  {t("Source:")} {data.source}
                </span>
              )}
            </li>
            <li className={row}>
              <span className="font-semibold">{t("Address")}:</span>&ensp;
              {shop.address ? (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    `${shop.name}, ${shop.address}`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className={link}
                >
                  {shop.address}
                </a>
              ) : (
                t("No address available.")
              )}
            </li>
            <li className={row}>
              <span className="font-semibold">{t("Phone")}:</span>&ensp;
              <Icon icon={faPhone} className="mr-2 text-red-600" />
              {/^\+?\d{5,15}$/.test(phone) ? (
                <a href={`tel:${phone}`} className={link}>
                  {shop.phone}
                </a>
              ) : (
                t("No phone number available.")
              )}
            </li>
            <li className={row}>
              <span className="font-semibold">{t("Website:")}</span>&ensp;
              <Icon icon={faGlobe} className="mr-2 text-red-600" />
              <a href={shop.website} target="_blank" rel="noreferrer" className={link}>
                {shop.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
              </a>
            </li>
          </ol>
          <div className="h-56 sm:h-auto sm:min-h-64 overflow-hidden rounded-md">
            {open && (
              <Map
                latitude={shop.lat}
                longitude={shop.long}
                zoom={15}
                query={[shop.name, shop.address].filter(Boolean).join(", ")}
              />
            )}
          </div>
        </div>
      </dialog>
    </li>
  );
}
