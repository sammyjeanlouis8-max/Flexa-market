import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  mediaList,
  moveLeft,
  serviceCopy,
  videoUrl,
} from "../../../../../lib/servicePresentation";
export {
  serviceCopy,
  phase,
  phases,
  mediaList,
} from "../../../../../lib/servicePresentation";
export function MediaOrder({
  items,
  change,
}: {
  items: string[];
  change: (urls: string[]) => void;
}) {
  const copy = serviceCopy(useTranslation().i18n.language);
  return items.length > 1 ? (
    <div className="flex flex-wrap gap-2">
      {items.slice(1).map((url, i) => (
        <button
          key={url}
          type="button"
          aria-label={copy.left + " " + (i + 2)}
          onClick={() => change(moveLeft(items, i + 1))}
          className="rounded-xl border px-3 py-3 text-emerald-800"
        >
          ← {i + 2}
        </button>
      ))}
    </div>
  ) : null;
}
function Frame({
  url,
  title,
  open,
}: {
  url: string;
  title: string;
  open: () => void;
}) {
  const [state, set] = useState("loading");
  const copy = serviceCopy(useTranslation().i18n.language);
  return (
    <>
      {state === "loading" && (
        <div
          role="status"
          className="absolute inset-0 animate-pulse bg-emerald-100"
        />
      )}
      {state === "error" ? (
        <p role="alert" className="grid h-full place-items-center">
          {copy.failed}
        </p>
      ) : videoUrl(url) ? (
        <video
          className="relative h-full w-full bg-black"
          src={url}
          controls
          playsInline
          preload="metadata"
          onLoadedMetadata={() => set("ready")}
          onError={() => set("error")}
        />
      ) : (
        <button
          type="button"
          className="relative h-full w-full"
          onClick={open}
          aria-label={copy.preview + " " + title}
        >
          <img
            src={url}
            alt={title}
            onLoad={() => set("ready")}
            onError={() => set("error")}
            className="h-full w-full object-cover"
          />
        </button>
      )}
    </>
  );
}
export function ServiceGallery({
  items,
  title,
}: {
  items: (string | undefined | null)[];
  title: string;
}) {
  const urls = mediaList(items);
  const [index, setIndex] = useState(0);
  const i = Math.min(index, urls.length - 1);
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef<number[] | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const copy = serviceCopy(useTranslation().i18n.language);
  const [zoom, setZoom] = useState(1);
  const pinch = useRef(1);
  const url = urls[i];
  useEffect(() => {
    const thumb = strip.current?.children[i] as HTMLElement | undefined;
    if (thumb && strip.current)
      strip.current.scrollTo({
        left:
          thumb.offsetLeft -
          strip.current.clientWidth / 2 +
          thumb.clientWidth / 2,
        behavior: "smooth",
      });
  }, [i]);
  if (!url) return null;
  function step(delta: number) {
    setIndex((i + delta + urls.length) % urls.length);
  }
  return (
    <section
      aria-label={title}
      className="min-w-0 space-y-2"
      onKeyDown={(e) => {
        if (dialog.current?.open) return;
        if (e.key === "ArrowLeft") step(-1);
        if (e.key === "ArrowRight") step(1);
      }}
    >
      <div
        className="relative aspect-video overflow-hidden rounded-2xl bg-emerald-50 sm:aspect-[3/1]"
        style={{ touchAction: "pan-y pinch-zoom" }}
        onTouchStart={(e) =>
          (touch.current =
            e.touches.length === 1
              ? [e.touches[0].clientX, e.touches[0].clientY]
              : null)
        }
        onTouchEnd={(e) => {
          if (!touch.current) return;
          const [x, y] = touch.current;
          const dx = e.changedTouches[0].clientX - x;
          if (
            Math.abs(dx) >
            Math.max(40, Math.abs(e.changedTouches[0].clientY - y))
          )
            step(dx < 0 ? 1 : -1);
          touch.current = null;
        }}
      >
        <div
          key={url}
          className="h-full motion-safe:animate-in motion-safe:fade-in"
        >
          <Frame
            url={url}
            title={title}
            open={() => {
              setZoom(1);
              dialog.current?.showModal();
            }}
          />
        </div>
        {urls.length > 1 && (
          <>
            {[-1, 1].map((dir) => (
              <button
                type="button"
                key={dir}
                aria-label={dir < 0 ? copy.previous : copy.next}
                onClick={() => step(dir)}
                className={
                  "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white text-black shadow-md " +
                  (dir < 0 ? "left-2" : "right-2")
                }
              >
                {dir < 0 ? <ChevronLeft /> : <ChevronRight />}
              </button>
            ))}
            <span
              aria-live="polite"
              className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/70 px-3 py-1 text-xs text-white"
            >
              {i + 1}/{urls.length}
            </span>
          </>
        )}
      </div>
      {urls.length > 1 && (
        <div ref={strip} className="relative flex gap-2 overflow-x-auto">
          {urls.map((u, j) => (
            <button
              key={u}
              type="button"
              aria-label={title + " " + (j + 1)}
              aria-pressed={i === j}
              className="grid aspect-[1.8] min-h-11 w-[18.5%] min-w-16 shrink-0 place-items-center overflow-hidden rounded-xl border-[3px] border-transparent bg-emerald-50 aria-pressed:border-green-600"
              onClick={() => setIndex(j)}
            >
              {videoUrl(u) ? (
                <Play />
              ) : (
                <img
                  loading="lazy"
                  className="h-full w-full object-cover"
                  alt=""
                  src={u}
                />
              )}
            </button>
          ))}
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label={title}
        className="m-auto h-dvh max-h-none w-screen max-w-none overflow-auto bg-black backdrop:bg-black"
        onTouchStart={(e) => {
          if (e.touches.length === 2)
            pinch.current = distance(e.touches) / zoom;
        }}
        onTouchMove={(e) => {
          if (e.touches.length === 2)
            setZoom(
              Math.max(1, Math.min(5, distance(e.touches) / pinch.current)),
            );
        }}
        style={{ touchAction: "pan-x pan-y" }}
      >
        {!videoUrl(url) && (
          <img
            src={url}
            alt={title}
            onDoubleClick={() => setZoom(zoom > 1 ? 1 : 2)}
            className="max-w-none object-contain"
            style={{ width: zoom * 100 + "%", height: zoom * 100 + "%" }}
          />
        )}
        <button
          type="button"
          autoFocus
          aria-label={copy.exit}
          className="fixed right-4 top-6 rounded-full bg-white p-3 text-black"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
      </dialog>
    </section>
  );
}
function distance(t: React.TouchList) {
  return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
}

import { getServicesFormSchema } from "@/lib/servicesFormSchemas";
export function ServiceFacts({
  slug,
  values,
}: {
  slug?: string | null;
  values?: Record<string, unknown>;
}) {
  const { t } = useTranslation();
  const label = (key: string, fallback: string) =>
    t(key, { defaultValue: fallback });
  const schema = getServicesFormSchema(slug || "", "publish");
  if (!schema || !values) return null;
  const fields = schema.fields.filter(
    (f) =>
      ![
        "title",
        "description",
        "currency",
        "priceMinor",
        "pricingModel",
        "packageBasicMinor",
        "packageStandardMinor",
        "packagePremiumMinor",
        "document",
        "image",
      ].includes(f.key) &&
      !["image", "document", "location", "address"].includes(f.type) &&
      values[f.key] != null,
  );
  if (!fields.length) return null;
  const facts = fields.map((f) => {
    const raw = values[f.key];
    const text = (Array.isArray(raw) ? raw : [raw])
      .map((value) => {
        if (typeof value === "boolean") return value ? "✓" : "–";
        const option = f.options?.find((o) => o.value === value);
        const fallback = String(value).replace(/_/g, " ");
        return option ? label(option.labelKey, fallback) : fallback;
      })
      .join(", ");
    const name = label(f.labelKey, f.key.replace(/([A-Z])/g, " $1"));
    return (
      <div key={f.key}>
        <dt className="font-bold capitalize text-green-900">{name}</dt>
        <dd>{text}</dd>
      </div>
    );
  });
  return (
    <dl className="grid gap-3 rounded-xl bg-green-50 p-4 text-sm sm:grid-cols-2">
      {facts}
    </dl>
  );
}
