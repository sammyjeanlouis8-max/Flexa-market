/**
 * Country-specific Flexa Restaurant browse categories and dish-name grouping.
 * Haiti menus surface Haitian food groups and live dish names.
 */

import { restaurantMenuCategoryBySlug } from "./restaurantMenuCategoriesCatalog";
import { cuisinePhraseIncludes, normalizeCuisineText } from "./restaurantCuisineMatch";

export type CountryCuisineCategory = {
  slug: string;
  query: string;
  kind: "all" | "cuisine" | "dish-group" | "dish";
  labelEn: string;
  labelFr: string;
  labelHt: string;
  labelEs: string;
  image: string;
  keywords: string[];
};

const IMG = {
  all: "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=400&h=400&q=80",
  haitian: "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=400&h=400&q=80",
  pizza: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&h=400&q=80",
  burger: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&h=400&q=80",
  chicken: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=400&h=400&q=80",
  seafood: "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=400&h=400&q=80",
  sandwich: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=400&h=400&q=80",
  dessert: "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=400&h=400&q=80",
  beverage: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=400&h=400&q=80",
  rice: "https://images.unsplash.com/photo-1516684732162-798a0062be99?auto=format&fit=crop&w=400&h=400&q=80",
  soup: "https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=400&h=400&q=80",
  plantain: "https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=400&h=400&q=80",
  grill: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=400&h=400&q=80",
};

function cat(
  partial: Omit<CountryCuisineCategory, "keywords"> & { keywords?: string[] },
): CountryCuisineCategory {
  return { keywords: partial.keywords || [partial.query, partial.slug], ...partial };
}

const ALL_CATEGORY = cat({
  slug: "all",
  query: "",
  kind: "all",
  labelEn: "All",
  labelFr: "Tout",
  labelHt: "Tout",
  labelEs: "Todo",
  image: IMG.all,
});

const HAITI_CATEGORIES: CountryCuisineCategory[] = [
  ALL_CATEGORY,
  cat({
    slug: "haitian",
    query: "haitian",
    kind: "cuisine",
    labelEn: "Haitian Food",
    labelFr: "Cuisine haïtienne",
    labelHt: "Manje Ayisyen",
    labelEs: "Comida haitiana",
    image: IMG.haitian,
    keywords: ["haitian", "haitienne", "ayisyen", "haiti"],
  }),
  cat({
    slug: "griot",
    query: "griot",
    kind: "dish-group",
    labelEn: "Griot",
    labelFr: "Griot",
    labelHt: "Griot",
    labelEs: "Griot",
    image: IMG.haitian,
    keywords: ["griot"],
  }),
  cat({
    slug: "diri-kole",
    query: "diri kole",
    kind: "dish-group",
    labelEn: "Rice and beans",
    labelFr: "Riz collé",
    labelHt: "Diri kole",
    labelEs: "Arroz con griot",
    image: IMG.rice,
    keywords: ["diri kole", "riz colle", "diri ak pwa", "riz djon"],
  }),
  cat({
    slug: "soup-joumou",
    query: "soup joumou",
    kind: "dish-group",
    labelEn: "Soup joumou",
    labelFr: "Soupe joumou",
    labelHt: "Soup joumou",
    labelEs: "Sopa joumou",
    image: IMG.soup,
    keywords: ["joumou", "soup joumou", "soupe joumou"],
  }),
  cat({
    slug: "bannann",
    query: "bannann",
    kind: "dish-group",
    labelEn: "Plantains",
    labelFr: "Bananes",
    labelHt: "Bannann",
    labelEs: "Platanos",
    image: IMG.plantain,
    keywords: ["bannann", "banane", "plantain", "bananes"],
  }),
  cat({
    slug: "tassot",
    query: "tassot",
    kind: "dish-group",
    labelEn: "Tassot",
    labelFr: "Tassot",
    labelHt: "Taso",
    labelEs: "Tassot",
    image: IMG.grill,
    keywords: ["tassot", "taso"],
  }),
  cat({
    slug: "poul-kreyol",
    query: "poul kreyol",
    kind: "dish-group",
    labelEn: "Creole chicken",
    labelFr: "Poulet créole",
    labelHt: "Poul kreyòl",
    labelEs: "Pollo criollo",
    image: IMG.chicken,
    keywords: ["poul kreyol", "poulet creole", "poule kreyol"],
  }),
  cat({
    slug: "lalo",
    query: "lalo",
    kind: "dish-group",
    labelEn: "Lalo",
    labelFr: "Lalo",
    labelHt: "Lalo",
    labelEs: "Lalo",
    image: IMG.haitian,
    keywords: ["lalo"],
  }),
];

const GENERIC_CATEGORIES: CountryCuisineCategory[] = [
  ALL_CATEGORY,
  cat({
    slug: "pizza",
    query: "pizza",
    kind: "cuisine",
    labelEn: "Pizza",
    labelFr: "Pizza",
    labelHt: "Pitza",
    labelEs: "Pizza",
    image: IMG.pizza,
  }),
  cat({
    slug: "burger",
    query: "burger",
    kind: "cuisine",
    labelEn: "Burgers",
    labelFr: "Burgers",
    labelHt: "Burgers",
    labelEs: "Hamburguesas",
    image: IMG.burger,
  }),
  cat({
    slug: "chicken",
    query: "chicken",
    kind: "cuisine",
    labelEn: "Chicken",
    labelFr: "Poulet",
    labelHt: "Poul",
    labelEs: "Pollo",
    image: IMG.chicken,
  }),
  cat({
    slug: "seafood",
    query: "seafood",
    kind: "cuisine",
    labelEn: "Seafood",
    labelFr: "Fruits de mer",
    labelHt: "Fwidmè",
    labelEs: "Mariscos",
    image: IMG.seafood,
  }),
  cat({
    slug: "sandwich",
    query: "sandwich",
    kind: "cuisine",
    labelEn: "Sandwiches",
    labelFr: "Sandwichs",
    labelHt: "Sandwitch",
    labelEs: "Sandwiches",
    image: IMG.sandwich,
  }),
  cat({
    slug: "dessert",
    query: "dessert",
    kind: "cuisine",
    labelEn: "Desserts",
    labelFr: "Desserts",
    labelHt: "Desè",
    labelEs: "Postres",
    image: IMG.dessert,
  }),
  cat({
    slug: "beverage",
    query: "beverage",
    kind: "cuisine",
    labelEn: "Beverages",
    labelFr: "Boissons",
    labelHt: "Bwason",
    labelEs: "Bebidas",
    image: IMG.beverage,
  }),
];

function countryKey(country: string | null | undefined): string {
  return normalizeCuisineText(country);
}

export function countryCuisineCatalog(country: string | null | undefined): CountryCuisineCategory[] {
  const key = countryKey(country);
  if (/haiti|ayiti/.test(key)) return HAITI_CATEGORIES;
  if (/dominican|dominicana/.test(key)) {
    return [
      ALL_CATEGORY,
      cat({
        slug: "dominican",
        query: "dominican",
        kind: "cuisine",
        labelEn: "Dominican Food",
        labelFr: "Cuisine dominicaine",
        labelHt: "Manje Dominiken",
        labelEs: "Comida dominicana",
        image: IMG.grill,
        keywords: ["dominican", "dominicano", "mangu", "sancocho"],
      }),
      ...GENERIC_CATEGORIES.filter((c) => c.slug !== "all"),
    ];
  }
  if (/jamaica/.test(key)) {
    return [
      ALL_CATEGORY,
      cat({
        slug: "jamaican",
        query: "jamaican",
        kind: "cuisine",
        labelEn: "Jamaican Food",
        labelFr: "Cuisine jamaïcaine",
        labelHt: "Manje Jamayiken",
        labelEs: "Comida jamaicana",
        image: IMG.grill,
        keywords: ["jamaican", "jerk", "ackee"],
      }),
      ...GENERIC_CATEGORIES.filter((c) => c.slug !== "all"),
    ];
  }
  return GENERIC_CATEGORIES;
}

export function inferCountryDishCategory(
  dishName: string | null | undefined,
  country: string | null | undefined,
): string | null {
  const hay = normalizeCuisineText(dishName);
  if (!hay) return null;
  for (const category of countryCuisineCatalog(country)) {
    if (category.kind !== "dish-group") continue;
    if (category.keywords.some((keyword) => cuisinePhraseIncludes(hay, keyword))) {
      return category.slug;
    }
  }
  return null;
}

export function resolvePublicDishCategory(
  storedCategory: string | null | undefined,
  dishName: string | null | undefined,
  country: string | null | undefined,
): string | null {
  const raw = String(storedCategory || "").trim();
  if (raw) {
    const official = restaurantMenuCategoryBySlug(raw);
    if (official) return official.slug;
    const inferredFromStored = inferCountryDishCategory(raw, country);
    if (inferredFromStored) return inferredFromStored;
    return raw;
  }
  return inferCountryDishCategory(dishName, country) || String(dishName || "").trim() || null;
}

export function dishNameCategorySlug(name: string): string {
  return `dish-${normalizeCuisineText(name).replace(/\s+/g, "-").slice(0, 48) || "item"}`;
}
