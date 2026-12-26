import type { MouseEvent } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { Heart, Star } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { addBeautyFavorite, removeBeautyFavorite, type BeautyBusiness } from "@/lib/beautyApi";
import { cn } from "@/lib/utils";

export function BeautyListingCard({
  business: b,
  favorited,
  onFavoriteChange,
}: {
  business: BeautyBusiness;
  favorited: boolean;
  onFavoriteChange: (id: number, next: boolean) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const open = !!b.openNow && !b.temporarilyClosed && !b.vacationMode;
  const photo = b.coverUrl || b.logoUrl || null;
  const rating = Number(b.avgRating || 0);

  async function toggleFavorite(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!user) {
      setLocation(`/auth/login?next=${encodeURIComponent(`/beauty/${b.id}`)}`);
      return;
    }
    const next = !favorited;
    onFavoriteChange(b.id, next);
    try {
      if (next) await addBeautyFavorite(b.id);
      else await removeBeautyFavorite(b.id);
    } catch {
      onFavoriteChange(b.id, favorited);
    }
  }

  return (
    <article
      className="overflow-hidden rounded-2xl bg-white shadow-[0_8px_20px_rgba(15,40,28,0.08)]"
      data-testid={`beauty-card-${b.id}`}
    >
      <Link href={`/beauty/${b.id}`} className="block">
        <div className="relative aspect-[4/3] bg-[#E7F3EC]">
          {photo ? (
            <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : null}
          <span
            className={cn(
              "absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold text-white",
              open ? "bg-[#039855]" : "bg-[#344054]",
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", open ? "bg-white" : "bg-[#FDA29B]")} />
            {open ? t("beauty.openBadge", { defaultValue: "Ouvert" }) : t("beauty.closed", { defaultValue: "Fermé" })}
          </span>
          <button
            type="button"
            onClick={(event) => void toggleFavorite(event)}
            className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#00583B] shadow-sm"
            aria-label={favorited ? t("beauty.unfavorite", { defaultValue: "Remove favorite" }) : t("beauty.favorite", { defaultValue: "Favorite" })}
            data-testid={`beauty-card-favorite-${b.id}`}
          >
            <Heart className={cn("h-4 w-4", favorited && "fill-[#00583B]")} />
          </button>
        </div>
        <div className="px-3 pb-3 pt-2.5">
          <h3 className="truncate text-[15px] font-extrabold text-[#171717]">{b.name}</h3>
          <p className="mt-1 flex items-center gap-1 text-[12px] font-semibold text-[#475467]">
            {rating > 0 ? (
              <>
                <Star className="h-3.5 w-3.5 fill-[#F5B942] text-[#F5B942]" />
                {rating.toFixed(1)}
                <span className="font-medium text-[#667085]">· {b.city}</span>
              </>
            ) : (
              <span className="font-medium text-[#667085]">{b.city}</span>
            )}
          </p>
          {b.homeServiceAvailable ? (
            <p className="mt-0.5 text-[12px] font-medium text-[#667085]">
              {t("beauty.homeMobile", { defaultValue: "À domicile / mobile" })}
            </p>
          ) : null}
        </div>
      </Link>
      <div className="px-3 pb-3">
        <Link
          href={`/beauty/book/${b.id}`}
          className="flex min-h-10 items-center justify-center rounded-full bg-[#00583B] text-[14px] font-extrabold text-white"
          data-testid={`beauty-card-book-${b.id}`}
        >
          {t("beauty.book", { defaultValue: "Réserver" })}
        </Link>
      </div>
    </article>
  );
}

export function BeautyListingCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
      <div className="aspect-[4/3] animate-pulse bg-[#E7F3EC]" />
      <div className="space-y-2 p-3">
        <div className="h-4 w-2/3 animate-pulse rounded bg-[#E7F3EC]" />
        <div className="h-3 w-1/2 animate-pulse rounded bg-[#F2F4F7]" />
        <div className="h-10 animate-pulse rounded-full bg-[#E7F3EC]" />
      </div>
    </div>
  );
}
