import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { cleanListingImageUrls } from "@/lib/listingImages";

type Props = {
  listingId: number;
  images: unknown;
};

/**
 * Horizontal square thumbs + lightbox for Admin Listings (desktop arrows when overflow).
 */
export default function AdminListingPhotoGallery({ listingId, images }: Props) {
  const { t } = useTranslation();
  const urls = useMemo(() => cleanListingImageUrls(images), [images]);
  const [index, setIndex] = useState<number | null>(null);
  const [failed, setFailed] = useState<Record<string, boolean>>({});

  if (urls.length === 0) {
    return (
      <p className="mt-1 text-[11px] font-semibold text-muted-foreground" data-testid={`admin-listing-photos-empty-${listingId}`}>
        {t("admin.listingsNoPhotos", { defaultValue: "No photos" })}
      </p>
    );
  }

  const active = index == null ? 0 : Math.max(0, Math.min(urls.length - 1, index));
  const activeUri = urls[active];

  return (
    <div className="mt-1.5" data-testid={`admin-listing-photos-${listingId}`}>
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
        {t("admin.listingsPhotoCount", { count: urls.length, defaultValue: "{{count}} photos" })}
      </p>
      <div className="group relative">
        <div className="flex gap-1.5 overflow-x-auto pb-1 scroll-smooth" data-testid={`admin-listing-photos-rail-${listingId}`}>
          {urls.map((uri, i) => {
            const broken = !!failed[uri];
            return (
              <button
                key={`${listingId}-${i}-${uri.slice(-20)}`}
                type="button"
                className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-border bg-muted"
                onClick={() => (broken ? setFailed((f) => ({ ...f, [uri]: false })) : setIndex(i))}
                data-testid={`admin-listing-${listingId}-thumb-${i}`}
              >
                {broken ? (
                  <span className="flex h-full items-center justify-center px-1 text-center text-[9px] font-bold text-red-600">
                    {t("admin.listingsPhotoRetry", { defaultValue: "Try again" })}
                  </span>
                ) : (
                  <img
                    src={uri}
                    alt=""
                    className="h-full w-full object-cover"
                    loading="lazy"
                    onError={() => setFailed((f) => ({ ...f, [uri]: true }))}
                  />
                )}
              </button>
            );
          })}
        </div>
        {urls.length > 4 ? (
          <>
            <button
              type="button"
              className="absolute left-0 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/90 p-1 shadow md:group-hover:block"
              onClick={(e) => {
                e.preventDefault();
                const el = e.currentTarget.parentElement?.querySelector("[data-testid^=admin-listing-photos-rail]") as HTMLElement | null;
                el?.scrollBy({ left: -120, behavior: "smooth" });
              }}
              aria-label={t("admin.listingsPrevPhoto", { defaultValue: "Previous" })}
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="absolute right-0 top-1/2 hidden -translate-y-1/2 rounded-full bg-white/90 p-1 shadow md:group-hover:block"
              onClick={(e) => {
                e.preventDefault();
                const el = e.currentTarget.parentElement?.querySelector("[data-testid^=admin-listing-photos-rail]") as HTMLElement | null;
                el?.scrollBy({ left: 120, behavior: "smooth" });
              }}
              aria-label={t("admin.listingsNextPhoto", { defaultValue: "Next" })}
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        ) : null}
      </div>

      {index != null ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          data-testid={`admin-listing-lightbox-${listingId}`}
          onClick={() => setIndex(null)}
        >
          <div
            className="relative w-full max-w-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between text-white">
              <span className="text-sm font-bold">
                {t("admin.listingsPhotoPosition", {
                  current: active + 1,
                  total: urls.length,
                  defaultValue: "{{current}}/{{total}}",
                })}
              </span>
              <button
                type="button"
                className="rounded-full bg-white/15 p-2"
                onClick={() => setIndex(null)}
                data-testid="admin-listing-lightbox-close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-black">
              {activeUri && !failed[activeUri] ? (
                <img
                  key={`${listingId}-lb-${active}-${activeUri.slice(-16)}`}
                  src={activeUri}
                  alt=""
                  className="max-h-full max-w-full object-contain"
                  onError={() => setFailed((f) => ({ ...f, [activeUri]: true }))}
                />
              ) : (
                <button
                  type="button"
                  className="text-sm font-bold text-red-300"
                  onClick={() => activeUri && setFailed((f) => ({ ...f, [activeUri]: false }))}
                >
                  {t("admin.listingsPhotoRetry", { defaultValue: "Try again" })}
                </button>
              )}
              {urls.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2 text-white disabled:opacity-30"
                    disabled={active <= 0}
                    onClick={() => setIndex(active - 1)}
                    data-testid="admin-listing-lightbox-prev"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2 text-white disabled:opacity-30"
                    disabled={active >= urls.length - 1}
                    onClick={() => setIndex(active + 1)}
                    data-testid="admin-listing-lightbox-next"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
