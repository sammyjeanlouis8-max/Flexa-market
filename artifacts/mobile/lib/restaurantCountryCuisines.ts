/** Country-specific restaurant browse categories and dish-name grouping. */

export type BrowseCuisineCategory = {
  slug: string;
  query: string;
  kind?: string;
  labelEn: string;
  labelFr: string;
  labelHt: string;
  labelEs: string;
  image: string;
};

const HAITIAN_IMG =
  "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=400&h=400&q=80";
const ALL_IMG =
  "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=400&h=400&q=80";

export function fallbackBrowseCategories(country?: string | null): BrowseCuisineCategory[] {
  const key = String(country || "").toLowerCase();
  if (/haiti|ayiti|haïti/.test(key)) {
    return [
      { slug: "all", query: "", labelEn: "All", labelFr: "Tout", labelHt: "Tout", labelEs: "Todo", image: ALL_IMG },
      { slug: "haitian", query: "haitian", labelEn: "Haitian Food", labelFr: "Cuisine haïtienne", labelHt: "Manje Ayisyen", labelEs: "Comida haitiana", image: HAITIAN_IMG },
      { slug: "griot", query: "griot", labelEn: "Griot", labelFr: "Griot", labelHt: "Griot", labelEs: "Griot", image: HAITIAN_IMG },
      { slug: "diri-kole", query: "diri kole", labelEn: "Rice and beans", labelFr: "Riz collé", labelHt: "Diri kole", labelEs: "Arroz con habichuelas", image: "https://images.unsplash.com/photo-1516684732162-798a0062be99?auto=format&fit=crop&w=400&h=400&q=80" },
      { slug: "soup-joumou", query: "soup joumou", labelEn: "Soup joumou", labelFr: "Soupe joumou", labelHt: "Soup joumou", labelEs: "Sopa joumou", image: "https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=400&h=400&q=80" },
      { slug: "bannann", query: "bannann", labelEn: "Plantains", labelFr: "Bananes", labelHt: "Bannann", labelEs: "Plátanos", image: "https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=400&h=400&q=80" },
      { slug: "tassot", query: "tassot", labelEn: "Tassot", labelFr: "Tassot", labelHt: "Taso", labelEs: "Tassot", image: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=400&h=400&q=80" },
      { slug: "poul-kreyol", query: "poul kreyol", labelEn: "Creole chicken", labelFr: "Poulet créole", labelHt: "Poul kreyòl", labelEs: "Pollo criollo", image: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=400&h=400&q=80" },
    ];
  }
  return [
    { slug: "all", query: "", labelEn: "All", labelFr: "Tout", labelHt: "Tout", labelEs: "Todo", image: ALL_IMG },
    { slug: "pizza", query: "pizza", labelEn: "Pizza", labelFr: "Pizza", labelHt: "Pitza", labelEs: "Pizza", image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&h=400&q=80" },
    { slug: "burger", query: "burger", labelEn: "Burgers", labelFr: "Burgers", labelHt: "Burgers", labelEs: "Hamburguesas", image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&h=400&q=80" },
    { slug: "chicken", query: "chicken", labelEn: "Chicken", labelFr: "Poulet", labelHt: "Poul", labelEs: "Pollo", image: "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=400&h=400&q=80" },
    { slug: "seafood", query: "seafood", labelEn: "Seafood", labelFr: "Fruits de mer", labelHt: "Fwidmè", labelEs: "Mariscos", image: "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=400&h=400&q=80" },
  ];
}

export function browseCategoryLabel(category: BrowseCuisineCategory, lang: string): string {
  if (lang === "ht") return category.labelHt;
  if (lang === "es") return category.labelEs;
  if (lang === "en") return category.labelEn;
  return category.labelFr;
}

const DISH_GROUP_LABELS: Record<string, { en: string; fr: string; ht: string; es: string }> = {
  griot: { en: "Griot", fr: "Griot", ht: "Griot", es: "Griot" },
  "diri-kole": { en: "Rice and beans", fr: "Riz collé", ht: "Diri kole", es: "Arroz" },
  "soup-joumou": { en: "Soup joumou", fr: "Soupe joumou", ht: "Soup joumou", es: "Sopa joumou" },
  bannann: { en: "Plantains", fr: "Bananes", ht: "Bannann", es: "Plátanos" },
  tassot: { en: "Tassot", fr: "Tassot", ht: "Taso", es: "Tassot" },
  "poul-kreyol": { en: "Creole chicken", fr: "Poulet créole", ht: "Poul kreyòl", es: "Pollo criollo" },
  lalo: { en: "Lalo", fr: "Lalo", ht: "Lalo", es: "Lalo" },
  food: { en: "Food", fr: "Plats", ht: "Manje", es: "Comida" },
  beverages: { en: "Beverages", fr: "Boissons", ht: "Bwason", es: "Bebidas" },
  desserts: { en: "Desserts", fr: "Desserts", ht: "Desè", es: "Postres" },
};

export function localizeDishCategory(category: string | null | undefined, lang: string, dishName?: string): string {
  const raw = String(category || "").trim();
  const mapped = DISH_GROUP_LABELS[raw];
  if (mapped) {
    if (lang === "ht") return mapped.ht;
    if (lang === "es") return mapped.es;
    if (lang === "en") return mapped.en;
    return mapped.fr;
  }
  return raw || String(dishName || "").trim() || "Menu";
}
