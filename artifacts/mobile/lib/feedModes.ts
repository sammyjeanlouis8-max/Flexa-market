/** Home personalized feed modes — must match API FeedMode. */
export type FeedMode = "for_you" | "newest" | "nearby" | "popular" | "promotions";

export const FEED_TABS = [
  { key: "for_you" as const, labelKey: "market_forYou" },
  { key: "newest" as const, labelKey: "market_feedNewest" },
  { key: "nearby" as const, labelKey: "market_feedNearby" },
  { key: "popular" as const, labelKey: "market_feedPopular" },
  { key: "promotions" as const, labelKey: "market_feedPromotions" },
] as const;

export const WHY_REASON_LABELS: Record<string, Record<string, string>> = {
  recent_searches: {
    fr: "Selon vos recherches récentes.",
    en: "Based on your recent searches.",
    es: "Según tus búsquedas recientes.",
    ht: "Daprè rechèch ou fèresman.",
  },
  similar_favorites: {
    fr: "Similaire à vos favoris.",
    en: "Similar to your favorites.",
    es: "Similar a tus favoritos.",
    ht: "Sanble ak favori ou yo.",
  },
  browsed_categories: {
    fr: "Selon les catégories que vous consultez.",
    en: "Based on categories you browse.",
    es: "Según las categorías que consultas.",
    ht: "Daprè kategori ou konsilte.",
  },
  popular_nearby: {
    fr: "Populaire dans votre région.",
    en: "Popular in your area.",
    es: "Popular en tu zona.",
    ht: "Popilè nan zòn ou.",
  },
  new_on_flexa: {
    fr: "Nouveauté sur Flexa Market.",
    en: "New on Flexa Market.",
    es: "Novedad en Flexa Market.",
    ht: "Nouvo sou Flexa Market.",
  },
  sponsored: {
    fr: "Produit sponsorisé.",
    en: "Sponsored product.",
    es: "Producto patrocinado.",
    ht: "Pwodui patwone.",
  },
};
