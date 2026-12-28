import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, UtensilsCrossed } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { availabilityLabelKey, formatMoney, type DailyMenuItem } from "@/lib/restaurantApi";
import { formatDishAvailabilityLine } from "@/lib/restaurantAvailability";
import { localizeDishCategory } from "@/lib/restaurantCountryCuisines";

export function RestaurantDishDetails({ item, restaurantName, canOrder, canReserve, onClose, onOrder, onReserve }: {
  item: DailyMenuItem;
  restaurantName: string;
  canOrder: boolean;
  canReserve: boolean;
  onClose: () => void;
  onOrder: () => void;
  onReserve: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language || "fr").slice(0, 2);
  const photos = Array.from(new Set((item.photos || []).filter(Boolean)));
  const gallery = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  function go(next: number) {
    const el = gallery.current;
    if (!el) return;
    const target = Math.max(0, Math.min(next, photos.length - 1));
    el.scrollTo({ left: target * el.clientWidth, behavior: "smooth" });
  }
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%_-_24px)] max-w-lg overflow-y-auto rounded-2xl p-4 sm:p-6" data-testid="restaurant-dish-detail">
        <DialogTitle className="pr-7 text-xl font-extrabold">{item.name}</DialogTitle>
        <DialogDescription>{restaurantName}</DialogDescription>
        <div className="relative overflow-hidden rounded-2xl bg-neutral-100">
          {photos.length ? (
            <div ref={gallery} className="flex snap-x snap-mandatory overflow-x-auto" tabIndex={0}
              aria-label={item.name} data-testid="restaurant-dish-gallery"
              onScroll={e => { const el = e.currentTarget; if (el.clientWidth) setIndex(Math.max(0, Math.min(photos.length - 1, Math.round(el.scrollLeft / el.clientWidth)))); }}>
              {photos.map((photo, i) => (
                <img key={photo} src={photo} alt={`${item.name} ${i + 1}/${photos.length}`} className="aspect-[4/3] w-full min-w-full snap-center object-contain" />
              ))}
            </div>
          ) : <div className="flex aspect-[4/3] items-center justify-center"><UtensilsCrossed className="h-10 w-10 text-muted-foreground" /></div>}
          {photos.length > 1 && <>
            <button type="button" disabled={index === 0} aria-label={t("common.previous", { defaultValue: "Previous" })} onClick={() => go(index - 1)}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/95 p-2 shadow disabled:opacity-40"><ChevronLeft className="h-6 w-6" /></button>
            <button type="button" disabled={index === photos.length - 1} aria-label={t("common.next", { defaultValue: "Next" })} onClick={() => go(index + 1)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/95 p-2 shadow disabled:opacity-40"><ChevronRight className="h-6 w-6" /></button>
            <span className="absolute bottom-3 right-3 rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-white">{index + 1} / {photos.length}</span>
          </>}
        </div>
        <p className="text-2xl font-extrabold text-[hsl(152,55%,28%)]">{formatMoney(item.price, item.currency)}</p>
        {item.description && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{item.description}</p>}
        {item.category && <p className="text-sm text-muted-foreground">{localizeDishCategory(item.category, lang, item.name)}</p>}
        {item.ingredients && <p className="text-sm text-muted-foreground">{t("restaurant.ingredients", { defaultValue: "Ingredients" })}: {item.ingredients}</p>}
        {item.allergens && <p className="text-sm text-muted-foreground">{t("restaurant.allergens")}: {item.allergens}</p>}
        <p className="text-sm text-muted-foreground">{formatDishAvailabilityLine(item, lang)} · {t(`restaurant.${availabilityLabelKey(item.availability)}`)}</p>
        {canOrder ? <button type="button" onClick={onOrder} data-testid="restaurant-dish-detail-add" className="min-h-12 w-full rounded-xl bg-[hsl(152,55%,28%)] font-extrabold text-white">{t("restaurant.addToCart")}</button>
          : canReserve ? <button type="button" onClick={onReserve} className="min-h-12 w-full rounded-xl bg-[hsl(152,55%,28%)] font-extrabold text-white">{t("restaurant.reserveForTomorrow")}</button>
          : <p className="rounded-xl bg-neutral-100 p-3 text-center text-sm font-semibold text-muted-foreground">{t("restaurant.notOrderableNow", { defaultValue: "This meal is not available right now." })}</p>}
      </DialogContent>
    </Dialog>
  );
}
