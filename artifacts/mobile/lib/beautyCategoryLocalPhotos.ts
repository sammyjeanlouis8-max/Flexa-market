/**
 * Bundled Séduire Beauty category photos (OTA-safe, no Unsplash dependency).
 * Keys match BEAUTY_PRIMARY_CATEGORIES.slug.
 */
export const BEAUTY_CATEGORY_LOCAL_PHOTOS: Record<string, number> = {
  "beauty-studio": require("../assets/beauty/categories/beauty-studio.jpg"),
  barbershop: require("../assets/beauty/categories/barbershop.jpg"),
  "nail-studio": require("../assets/beauty/categories/nail-studio.jpg"),
  "makeup-studio": require("../assets/beauty/categories/makeup-studio.jpg"),
  "braids-locs": require("../assets/beauty/categories/braids-locs.jpg"),
  "spa-massage": require("../assets/beauty/categories/spa-massage.jpg"),
  "lashes-brows": require("../assets/beauty/categories/lashes-brows.jpg"),
  "skin-care": require("../assets/beauty/categories/skin-care.jpg"),
  "wigs-extensions": require("../assets/beauty/categories/wigs-extensions.jpg"),
  "bridal-beauty": require("../assets/beauty/categories/bridal-beauty.jpg"),
  "waxing-studio": require("../assets/beauty/categories/waxing-studio.jpg"),
  "mobile-beauty": require("../assets/beauty/categories/mobile-beauty.jpg"),
};

export function beautyCategoryLocalPhoto(slug: string): number | undefined {
  return BEAUTY_CATEGORY_LOCAL_PHOTOS[slug];
}
