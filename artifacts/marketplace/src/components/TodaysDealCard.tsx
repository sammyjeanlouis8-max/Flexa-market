import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Crown, Eye, Heart, MapPin, Zap } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useFavorites } from "@/contexts/favorites";
import { useAddFavorite, useRemoveFavorite, getGetFavoritesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { formatPrice } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { isActivelyBoosted } from "@/lib/todaysDeals";

export type TodaysDealListing = {
  id: number;
  title: string;
  price: number;
  currency?: string | null;
  images: string[];
  location: string;
  city?: string | null;
  country?: string | null;
  condition?: string;
  isBoosted: boolean;
  boostExpiresAt?: string | null;
  isFeatured?: boolean;
  category?: string | null;
  subcategory?: string | null;
  favoriteCount?: number;
  viewCount?: number;
  sellerId?: number;
  isFavorited?: boolean;
};

/**
 * Vertical product card for the responsive Today's Deals / Today's Picks grid.
 * Badge rules: Boosted only when actively boosted; Featured only when isFeatured
 * and not boosted. Never invents views, likes, or promotional statuses.
 */
export default function TodaysDealCard({ listing }: { listing: TodaysDealListing }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { isFavorited, markFavorited, markUnfavorited } = useFavorites();
  const addFavorite = useAddFavorite();
  const removeFavorite = useRemoveFavorite();

  const images = (listing.images ?? []).filter((img) => img && img.trim().length > 0);
  const image = images[0] ?? null;
  const place = listing.city || listing.location || "";
  const categoryLabel = listing.subcategory || listing.category || null;
  const activelyBoosted = isActivelyBoosted(listing);
  const showFeatured = !activelyBoosted && !!listing.isFeatured;
  const views = listing.viewCount ?? 0;
  const isOwner = user && listing.sellerId ? user.id === listing.sellerId : false;
  const liked = isFavorited(listing.id) || (listing.isFavorited ?? false);
  const [likeCount, setLikeCount] = useState(listing.favoriteCount ?? 0);

  useEffect(() => {
    setLikeCount(listing.favoriteCount ?? 0);
  }, [listing.favoriteCount, listing.id]);

  const handleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user || isOwner) return;
    if (liked) {
      markUnfavorited(listing.id);
      setLikeCount((c) => Math.max(0, c - 1));
      removeFavorite.mutate({ listingId: listing.id }, {
        onError: () => {
          markFavorited(listing.id);
          setLikeCount((c) => c + 1);
        },
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getGetFavoritesQueryKey() }),
      });
    } else {
      markFavorited(listing.id);
      setLikeCount((c) => c + 1);
      addFavorite.mutate({ listingId: listing.id }, {
        onError: () => {
          markUnfavorited(listing.id);
          setLikeCount((c) => Math.max(0, c - 1));
        },
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getGetFavoritesQueryKey() }),
      });
    }
  };

  return (
    <article
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-border/80 bg-white shadow-sm dark:bg-card"
      data-testid={`todays-deal-card-${listing.id}`}
      data-boosted={activelyBoosted ? "true" : "false"}
    >
      <Link
        href={`/listings/${listing.id}`}
        className="listing-card-media relative block aspect-square overflow-hidden bg-muted"
      >
        {image ? (
          <img
            src={image}
            alt={listing.title}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[11px] text-muted-foreground">
            {t("home.noImage", { defaultValue: "No image" })}
          </div>
        )}

        {activelyBoosted && (
          <span
            className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-violet-600 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-white shadow"
            data-testid="badge-boosted-overlay"
          >
            <Zap className="h-2.5 w-2.5 fill-white" />
            {t("home.boostedBadge", { defaultValue: "Boosted" })}
          </span>
        )}
        {showFeatured && (
          <span
            className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-orange-500 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-white shadow"
            data-testid="badge-featured-overlay"
          >
            <Crown className="h-2.5 w-2.5" />
            {t("home.featuredBadge", { defaultValue: "Featured" })}
          </span>
        )}

        {!isOwner && user && (
          <button
            type="button"
            onClick={handleLike}
            className={cn(
              "absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full shadow-md transition-colors",
              liked ? "bg-red-500 text-white" : "bg-black/55 text-white hover:bg-red-500",
            )}
            aria-label={liked ? "Unlike" : "Like"}
            data-testid={`todays-deal-like-${listing.id}`}
          >
            <Heart className={cn("h-3.5 w-3.5", liked && "fill-white")} />
          </button>
        )}

        {images.length > 1 && (
          <span className="absolute bottom-2 left-2 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
            1/{images.length}
          </span>
        )}
      </Link>

      <div className="listing-card-info flex min-h-0 flex-1 flex-col p-1.5 sm:p-2.5">
        <Link href={`/listings/${listing.id}`} className="min-w-0">
          <h3 className="listing-card-title line-clamp-2 text-[11px] font-bold leading-[14px] text-foreground sm:text-[13px] sm:leading-snug">
            {listing.title}
          </h3>
        </Link>
        <p className="listing-card-price mt-1 text-[14px] font-extrabold tabular-nums leading-[18px] text-[#222] sm:text-base">
          {formatPrice(listing.price, listing.country, listing.currency)}
        </p>
        {place ? (
          <p className="mt-0.5 flex min-w-0 items-center gap-0.5 text-[9px] text-muted-foreground sm:mt-1 sm:gap-1 sm:text-[11px]">
            <MapPin className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" />
            <span className="truncate">{place}</span>
          </p>
        ) : null}
        {categoryLabel ? (
          <span className="mt-1 hidden max-w-full self-start truncate rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-flex">
            {categoryLabel}
          </span>
        ) : null}

        <div className="mt-auto flex items-center gap-1.5 border-t border-border/60 pt-1.5 mt-1.5 sm:gap-2 sm:pt-2 sm:mt-2">
          <span className="inline-flex items-center gap-0.5 text-[9px] font-medium tabular-nums text-muted-foreground sm:text-[10px]">
            <Eye className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" />
            {views}
          </span>
          <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold tabular-nums text-muted-foreground sm:text-[10px]">
            <Heart className="h-2.5 w-2.5 shrink-0 fill-rose-500 text-rose-500 sm:h-3 sm:w-3" />
            {likeCount}
          </span>
          {activelyBoosted && (
            <span
              className="ml-auto inline-flex items-center gap-0.5 rounded-full border border-emerald-500/70 bg-white px-1 py-0.5 text-[8px] font-bold text-emerald-600 dark:bg-transparent sm:px-1.5 sm:text-[9px]"
              data-testid="badge-boosted-footer"
            >
              <Zap className="h-2 w-2 fill-emerald-500 text-emerald-500 sm:h-2.5 sm:w-2.5" />
              {t("home.boostedBadge", { defaultValue: "Boosted" })}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
