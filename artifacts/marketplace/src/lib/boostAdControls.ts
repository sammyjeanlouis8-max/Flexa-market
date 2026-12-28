/**
 * Pure helpers for the interstitial boost ad player controls.
 * Keeps CTA / skip label selection and Home promo strip selection testable
 * without mounting the React overlay.
 */

export type BoostCtaType =
  | "message"
  | "whatsapp"
  | "link"
  | "buy_now"
  | "none"
  | string
  | null
  | undefined;

export type TranslateFn = (
  key: string,
  options?: Record<string, unknown>,
) => string;

/** Resolve the short in-player CTA pill label (no product title banner). */
export function resolveBoostAdCtaLabel(opts: {
  ctaType: BoostCtaType;
  customText?: string | null;
  t: TranslateFn;
}): string {
  const custom = opts.customText?.trim();
  if (custom) return custom;

  switch (opts.ctaType) {
    case "message":
      return opts.t("boostAd.messageOnFlexa", {
        defaultValue: opts.t("booster.cta.message", {
          defaultValue: "Message on Flexa",
        }),
      });
    case "whatsapp":
      return opts.t("boostAd.chatWhatsApp", { defaultValue: "Chat on WhatsApp" });
    case "link":
      return opts.t("boostAd.visitLink", { defaultValue: "Visit" });
    case "buy_now":
      return opts.t("buttons.buyNow", { defaultValue: "Buy Now" });
    default:
      return opts.t("boostAd.viewListing", { defaultValue: "View listing" });
  }
}

/** Skip-ready label (visible + aria). */
export function resolveBoostAdSkipLabel(t: TranslateFn): string {
  return t("boostAd.skipAd", {
    defaultValue: t("boostAd.skip", { defaultValue: "Skip Ad" }),
  });
}

/**
 * Countdown label with i18next pluralization (`count`) and English fallbacks.
 * Prefer `boostAd.skipInSeconds` / `_one` / `_other`; fall back to legacy keys.
 */
export function resolveBoostAdSkipInLabel(
  t: TranslateFn,
  seconds: number,
): string {
  const count = Math.max(0, Math.floor(seconds));
  const plural = t("boostAd.skipInSeconds", {
    count,
    seconds: count,
    defaultValue: "",
  });
  if (plural && plural !== "boostAd.skipInSeconds") return plural;

  const labeled = t("boostAd.skipInLabel", {
    count,
    seconds: count,
    defaultValue: "",
  });
  if (labeled && labeled !== "boostAd.skipInLabel") return labeled;

  const legacy = t("boostAd.skipIn", {
    count,
    seconds: count,
    defaultValue: "",
  });
  if (legacy && legacy !== "boostAd.skipIn") return legacy;

  return count === 1 ? `Skip in ${count} s` : `Skip in ${count} s`;
}

export type HomePromoCandidate = {
  id: number;
  boostEndAt?: string | null;
  createdAt?: string | null;
  boostStartAt?: string | null;
};

/**
 * Hard cap for promotional video cards on Home across every viewer role and
 * layout variant. The full /videos feed stays uncapped; only Home is limited.
 */
export const HOME_PROMO_VIDEO_CARD_LIMIT = 3;

/**
 * Bound the Home preview query so we never pull a large feed just to paint
 * three cards. Eligibility filtering still happens server-side; this is only a
 * request ceiling for the Home strip.
 */
export const HOME_PROMO_VIDEO_PREVIEW_QUERY_LIMIT = 3;

/** Large desktop can show one six-column row of eligible promo cards. */
export const HOME_PROMO_VIDEO_DESKTOP_LIMIT = 6;

/** Match the regular homepage product grid column count. */
export function homePromoCardLimit(viewportWidth: number): number {
  if (viewportWidth >= 1440) return 6;
  if (viewportWidth >= 1280) return 5;
  if (viewportWidth >= 1024) return 4;
  return HOME_PROMO_VIDEO_CARD_LIMIT;
}

/**
 * Filter live (in-window) promos and hard-cap at `limit` (default 3).
 * Do NOT re-sort — preserve server personalized rotation order.
 */
export function selectHomePromoVideos<T extends HomePromoCandidate>(
  videos: T[],
  limit = HOME_PROMO_VIDEO_CARD_LIMIT,
  nowMs: number = Date.now(),
): T[] {
  const seen = new Set<number>();

  return videos
    .filter((video) => {
      if (seen.has(video.id)) return false;

      const end = Date.parse(video.boostEndAt ?? "");
      if (!Number.isFinite(end) || end <= nowMs) {
        return false;
      }

      if (video.boostStartAt) {
        const start = Date.parse(video.boostStartAt);
        if (!Number.isFinite(start) || start > nowMs) {
          return false;
        }
      }

      seen.add(video.id);
      return true;
    })
    .slice(0, Math.min(HOME_PROMO_VIDEO_DESKTOP_LIMIT, Math.max(0, limit)));
}

/**
 * Fill remaining Home promo slots with products. Video count alone drives how
 * many slots remain — never exclude a product because its numeric id matches a
 * video id (separate entity spaces).
 */
export function selectHomePromoFillers<T extends { id: number }>(
  products: T[],
  videoCount: number,
  limit = HOME_PROMO_VIDEO_CARD_LIMIT,
): T[] {
  const cap = Math.min(HOME_PROMO_VIDEO_DESKTOP_LIMIT, Math.max(0, limit));
  const remainingSlots = Math.max(0, cap - Math.max(0, videoCount));
  if (remainingSlots === 0) return [];

  const seen = new Set<number>();
  return products
    .filter((product) => {
      if (seen.has(product.id)) return false;
      seen.add(product.id);
      return true;
    })
    .slice(0, remainingSlots);
}
