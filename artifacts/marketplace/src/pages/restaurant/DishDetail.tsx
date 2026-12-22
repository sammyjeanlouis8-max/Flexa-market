import { servingHours } from "../../../../../lib/restaurant/menuSafety";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatMoney, type DailyMenuItem } from "@/lib/restaurantApi";

export function DishDetail({
  dish, galleryPhotos, initialIndex = 0,
  restaurant,
  dateLabel,
  close,
  action,
  actionLabel,
}: {
  restaurant: string;
  close: () => void;
  initialIndex?: number;
} & ({
  dish: DailyMenuItem;
  galleryPhotos?: never;
  dateLabel: string;
  action?: (quantity: number) => void;
  actionLabel: string;
} | {
  dish?: never;
  galleryPhotos: string[];
  dateLabel?: never;
  action?: never;
  actionLabel?: never;
})) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const [quantity, setQuantity] = useState(1);
  const photos = dish?.photos ?? galleryPhotos ?? [];
  const photoTitle = dish?.name ?? restaurant;
  const [index, setIndex] = useState(initialIndex);
  const [full, setFull] = useState(!dish);
  const [zoom, setZoom] = useState(1);
  const touch = useRef({ x: 0, y: 0, distance: 0, scale: 1 });
  const images = photos;
  const count = images.length;
  useEffect(() => { if (index >= count) setIndex(0); }, [index, count]);
  const select = (i: number) => {
    setZoom(1);
    const next = (i + count) % count;
    setIndex(next);
    dialog.current?.querySelector(`[data-thumbnail="${next}"]`)?.scrollIntoView({ block:"nearest", inline:"nearest" });
  };
  const exit = () => {
    if (full && dish) {
      setFull(false);
      setZoom(1);
    } else close();
  };
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = old;
    };
  }, []);
  const control =
    "h-11 min-w-11 rounded-full bg-white text-xl font-bold text-slate-900 shadow";
  return (
    <dialog
      ref={dialog}
      aria-label={photoTitle}
      onCancel={(e) => {
        e.preventDefault();
        exit();
      }}
      onKeyDown={(e) => {
        if (count > 1 && e.key === "ArrowRight") select(index + 1);
        if (count > 1 && e.key === "ArrowLeft") select(index - 1);
      }}
      className={
        full
          ? "fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-black text-white"
          : "fixed inset-0 m-auto h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-white text-slate-950 backdrop:bg-black/70 dark:bg-slate-900 dark:text-white md:h-fit md:max-h-[94dvh] md:max-w-5xl md:rounded-3xl"
      }
    >
      <div className={full ? "" : "grid md:grid-cols-[55%_45%]"}>
        <div className="relative min-w-0">
          <button
            className={control + " absolute left-3 top-[max(.75rem,env(safe-area-inset-top))] z-10"}
            onClick={exit}
            aria-label={t(full ? "restaurant.dishClose" : "restaurant.dishBack")}
          >
            {full ? "×" : "←"}
          </button>
          {!count && <div className="h-16"/>}
          {count > 0 && (
            <>
              <div
                className={
                  "relative flex items-center justify-center overflow-hidden " +
                  (full ? "h-[86dvh]" : "aspect-[4/3] bg-emerald-50")
                }
                style={{ touchAction: full ? "none" : "pan-y" }}
                onTouchStart={({ touches: a }) => {
                  touch.current = {
                    x: a[0].clientX,
                    y: a[0].clientY,
                    distance:
                      a.length === 2
                        ? Math.hypot(
                            a[0].clientX - a[1].clientX,
                            a[0].clientY - a[1].clientY,
                          )
                        : 0,
                    scale: zoom,
                  };
                }}
                onTouchMove={({ touches: a }) => {
                  const s = touch.current;
                  if (full && a.length === 2 && s.distance)
                    setZoom(
                      Math.max(
                        1,
                        Math.min(
                          4,
                          (s.scale *
                            Math.hypot(
                              a[0].clientX - a[1].clientX,
                              a[0].clientY - a[1].clientY,
                            )) /
                            s.distance,
                        ),
                      ),
                    );
                }}
                onTouchEnd={(e) => {
                  const s = touch.current,
                    dx = e.changedTouches[0].clientX - s.x;
                  if (
                    !s.distance &&
                    count > 1 &&
                    Math.abs(dx) > 45 &&
                    Math.abs(dx) > Math.abs(e.changedTouches[0].clientY - s.y)
                  ) {
                    e.preventDefault();
                    select(index + (dx < 0 ? 1 : -1));
                  }
                }}
              >
                <button
                  className="h-full w-full"
                  onClick={() =>
                    full ? setZoom(zoom === 1 ? 2 : 1) : setFull(true)
                  }
                >
                  <img
                    className={
                      full
                        ? "h-full w-full object-contain"
                        : "h-full w-full object-cover"
                    }
                    style={{ transform: "scale(" + zoom + ")" }}
                    src={images[index] ?? images[0]}
                    alt={photoTitle}
                  />
                </button>
                {count > 1 && (
                  <>
                    <span className="absolute right-3 top-3 rounded-full bg-black/75 px-3 py-1 text-white">
                      {index + 1} / {count}
                    </span>
                    <button
                      className={control + " absolute left-2"}
                      aria-label={t("restaurant.dishPrev")}
                      onClick={() => select(index - 1)}
                    >
                      ‹
                    </button>
                    <button
                      className={control + " absolute right-2"}
                      aria-label={t("restaurant.dishNext")}
                      onClick={() => select(index + 1)}
                    >
                      ›
                    </button>
                    {count <= 10 && !full && <div className="pointer-events-none absolute bottom-3 flex gap-1 rounded-full bg-white p-2">
                      {images.map((_, i) => (
                        <span
                          key={i}
                          className={
                            "size-2 rounded-full " +
                            (i === index ? "bg-emerald-800" : "bg-slate-300")
                          }
                        />
                      ))}
                    </div>}
                  </>
                )}
                {full && (
                  <div className="absolute bottom-3 right-3 flex gap-2">
                    <button
                      className={control}
                      onClick={() => setZoom(Math.max(1, zoom - 0.5))}
                    >
                      −
                    </button>
                    <button
                      className={control}
                      onClick={() => setZoom(Math.min(4, zoom + 0.5))}
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
              {count > 1 && (
                <div className="flex gap-2 overflow-x-auto p-3">
                  {images.map((src, i) => (
                    <button
                      className={
                        "shrink-0 rounded-xl p-0.5 " +
                        (index === i ? "ring-2 ring-emerald-600" : "")
                      }
                      key={i}
                      data-thumbnail={i}
                      aria-pressed={index === i}
                      onClick={() => select(i)}
                    >
                      <img
                        loading="lazy"
                        className="h-14 w-20 rounded-xl object-cover"
                        src={src}
                        alt={photoTitle + " " + (i + 1)}
                      />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        {!full && dish && (
          <section className="min-w-0 space-y-3 break-words p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:space-y-4 md:p-8">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              {restaurant}
            </p>
            <h2 className="text-3xl font-black">{dish.name}</h2>
            <p className="text-sm font-medium">{dateLabel} {servingHours(dish)}</p>
            <p className="text-sm font-semibold">{t(action ? "restaurant.dishAvailable" : "restaurant.dishUnavailable")}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-2xl font-bold text-emerald-800 dark:text-emerald-300">
                {formatMoney(dish.price, dish.currency)}
              </p>
              {action && (
                <div className="inline-flex items-center gap-3 rounded-full border">
                  <button
                    className={control}
                    disabled={quantity === 1}
                    onClick={() => setQuantity(quantity - 1)}
                  >
                    −
                  </button>
                  <output>{quantity}</output>
                  <button
                    className={control}
                    disabled={quantity === 20}
                    onClick={() => setQuantity(quantity + 1)}
                  >
                    +
                  </button>
                </div>
              )}
            </div>
            <p className="whitespace-pre-wrap leading-relaxed">
              {dish.description}
            </p>
            {dish.ingredients && (
              <p>
                <b>{t("restaurant.dishIngredients")}</b> {dish.ingredients}
              </p>
            )}
            {dish.portionInfo && <p>{dish.portionInfo}</p>}
            {dish.allergens && (
              <p>
                {t("restaurant.allergens")} {dish.allergens}
              </p>
            )}
            {dish.prepMinutes && (
              <p>
                {t("restaurant.dishPrep")} · {dish.prepMinutes} min
              </p>
            )}
            {action && (
              <button
                onClick={() => action(quantity)}
                className="w-full rounded-xl bg-emerald-800 p-4 font-bold text-white shadow-lg"
              >
                {actionLabel} · {formatMoney(dish.price * quantity, dish.currency)}
              </button>

            )}
          </section>
        )}
      </div>
    </dialog>
  );
}
