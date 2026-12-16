/**
 * Official Flexa Restaurant menu item categories for dynamic forms.
 * Free-text category names are rejected on create/edit when form validation is required.
 */

export type RestaurantMenuCategoryDef = {
  slug: string;
  nameEn: string;
  nameFr: string;
  nameHt: string;
  nameEs: string;
};

export const RESTAURANT_MENU_CATEGORIES: RestaurantMenuCategoryDef[] = [
  {
    slug: "food",
    nameEn: "Food",
    nameFr: "Plats",
    nameHt: "Manje",
    nameEs: "Comida",
  },
  {
    slug: "beverages",
    nameEn: "Beverages",
    nameFr: "Boissons",
    nameHt: "Bwason",
    nameEs: "Bebidas",
  },
  {
    slug: "desserts",
    nameEn: "Desserts",
    nameFr: "Desserts",
    nameHt: "Desè",
    nameEs: "Postres",
  },
  {
    slug: "combos",
    nameEn: "Combos",
    nameFr: "Menus combinés",
    nameHt: "Konbo",
    nameEs: "Combos",
  },
  {
    slug: "breakfast",
    nameEn: "Breakfast",
    nameFr: "Petit-déjeuner",
    nameHt: "Dejene",
    nameEs: "Desayuno",
  },
  {
    slug: "sides",
    nameEn: "Sides",
    nameFr: "Accompagnements",
    nameHt: "Akonpayman",
    nameEs: "Acompañamientos",
  },
];

export function restaurantMenuCategoryBySlug(slug: string): RestaurantMenuCategoryDef | undefined {
  return RESTAURANT_MENU_CATEGORIES.find((c) => c.slug === slug);
}

export function isOfficialRestaurantMenuCategory(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return !!restaurantMenuCategoryBySlug(String(slug).trim());
}
