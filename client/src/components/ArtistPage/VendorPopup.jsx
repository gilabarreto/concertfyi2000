import { useId, useRef } from "react";
import Icon from "../Icon";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";

import { useT } from "../../i18n";
// `trigger` swaps the pill for another opener (a disco cover in Keep Listening).
// `intro` + `list` ([{ name, detail, href, domain, rel }]) render a list of links instead of
// the row of tiles (record shops in Keep Listening, which can be a dozen).
export default function VendorPopup({ icon, title, vendors = [], trigger, intro, list }) {
  const t = useT();
  const dialogRef = useRef(null);
  const titleId = useId();
  const hasSubtitle = vendors.some((vendor) => vendor.subtitle);

  return (
    <>
      {trigger ? (
        trigger(() => dialogRef.current.showModal())
      ) : (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => dialogRef.current.showModal()}
          className="flex shrink-0 items-center gap-1 px-2.5 py-1 rounded-full border border-zinc-300 text-[12px] leading-4 whitespace-nowrap text-zinc-500 hover:border-red-600 hover:text-red-600"
        >
          <Icon icon={icon} className="text-[0.65rem]" />
          {title}
        </button>
      )}
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-white p-6 backdrop:bg-black/50"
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
          {title}
        </h3>
        <button
          type="button"
          aria-label={t("Close {title}", { title })}
          onClick={() => dialogRef.current.close()}
          className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded text-zinc-500 hover:text-red-600"
        >
          <Icon icon={faXmark} />
        </button>
        {vendors.length > 0 && (
          <ul className="mt-2 flex justify-center gap-x-2 sm:gap-x-4">
            {vendors.map((vendor) => (
              <li key={vendor.name} className="min-w-0 flex-1 max-w-28">
                <a
                  className="flex flex-col items-center gap-1 rounded px-1 py-2 hover:text-red-800 hover:bg-zinc-100 sm:px-3"
                  href={vendor.href}
                  download={vendor.download}
                  target={vendor.download ? undefined : "_blank"}
                  rel={vendor.rel || "noopener noreferrer"}
                >
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${vendor.domain}&sz=64`}
                    alt=""
                    className="h-8 w-8 object-contain"
                    width="32"
                    height="32"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.visibility = "hidden";
                    }}
                  />
                  <span className="text-sm text-center">{vendor.name}</span>
                  {hasSubtitle && (
                    <span className="text-sm font-semibold text-center">
                      {vendor.subtitle || " "}
                    </span>
                  )}
                </a>
              </li>
            ))}
          </ul>
        )}
        {intro && <p className="mt-1 text-center text-sm text-zinc-500">{intro}</p>}
        {list?.length > 0 && (
          <ul className="mt-3 max-h-[60vh] overflow-y-auto divide-y divide-zinc-100">
            {list.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  target="_blank"
                  rel={item.rel || "noopener noreferrer"}
                  className="flex items-center gap-3 rounded px-2 py-2 hover:bg-zinc-100 hover:text-red-800"
                >
                  <img
                    src={`https://www.google.com/s2/favicons?domain=${item.domain}&sz=64`}
                    alt=""
                    className="h-6 w-6 shrink-0 object-contain"
                    width="24"
                    height="24"
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.visibility = "hidden";
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold">{item.name}</span>
                    {item.detail && (
                      <span className="block truncate text-sm text-zinc-500">{item.detail}</span>
                    )}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </dialog>
    </>
  );
}
