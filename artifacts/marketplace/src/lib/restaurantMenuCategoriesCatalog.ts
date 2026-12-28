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
  {
    slug: "appetizers",
    nameEn: "Appetizers",
    nameFr: "Entrées",
    nameHt: "Antre",
    nameEs: "Aperitivos",
  },
  {
    slug: "main-dishes",
    nameEn: "Main Dishes",
    nameFr: "Plats principaux",
    nameHt: "Pla prensipal",
    nameEs: "Platos principales",
  },
  {
    slug: "rice-dishes",
    nameEn: "Rice Dishes",
    nameFr: "Plats de riz",
    nameHt: "Pla diri",
    nameEs: "Platos de arroz",
  },
  {
    slug: "chicken",
    nameEn: "Chicken",
    nameFr: "Poulet",
    nameHt: "Poul",
    nameEs: "Pollo",
  },
  {
    slug: "beef",
    nameEn: "Beef",
    nameFr: "Bœuf",
    nameHt: "Vyann bèf",
    nameEs: "Carne de res",
  },
  {
    slug: "pork",
    nameEn: "Pork",
    nameFr: "Porc",
    nameHt: "Vyann kochon",
    nameEs: "Cerdo",
  },
  {
    slug: "seafood",
    nameEn: "Seafood",
    nameFr: "Fruits de mer",
    nameHt: "Fwidmè",
    nameEs: "Mariscos",
  },
  {
    slug: "vegetarian",
    nameEn: "Vegetarian Dishes",
    nameFr: "Plats végétariens",
    nameHt: "Pla vejetaryen",
    nameEs: "Platos vegetarianos",
  },
  {
    slug: "fast-food",
    nameEn: "Fast Food",
    nameFr: "Restauration rapide",
    nameHt: "Fast-food",
    nameEs: "Comida rápida",
  },
  {
    slug: "sandwiches",
    nameEn: "Sandwiches",
    nameFr: "Sandwichs",
    nameHt: "Sandwitch",
    nameEs: "Sándwiches",
  },
  {
    slug: "pizza",
    nameEn: "Pizza",
    nameFr: "Pizzas",
    nameHt: "Pitza",
    nameEs: "Pizzas",
  },
  {
    slug: "salads",
    nameEn: "Salads",
    nameFr: "Salades",
    nameHt: "Salad",
    nameEs: "Ensaladas",
  },
  {
    slug: "local-specialties",
    nameEn: "Local Specialties",
    nameFr: "Spécialités locales",
    nameHt: "Espesyalite lokal",
    nameEs: "Especialidades locales",
  },
];

export function restaurantMenuCategoryBySlug(slug: string): RestaurantMenuCategoryDef | undefined {
  return RESTAURANT_MENU_CATEGORIES.find((c) => c.slug === slug);
}

export function isOfficialRestaurantMenuCategory(slug: string | null | undefined): boolean {
  if (!slug) return false;
  return !!restaurantMenuCategoryBySlug(String(slug).trim());
}
