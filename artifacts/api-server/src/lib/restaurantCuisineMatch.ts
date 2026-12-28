/**
 * Accent- and alias-aware cuisine / dish matching for Flexa Restaurant browse.
 * Home tiles send slugs such as "haitian"; restaurants often store "Haitian Cuisine".
 */

export function normalizeCuisineText(value: string | null | undefined): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const CUISINE_ALIASES: Record<string, string[]> = {
  haitian: [
    "haitian",
    "haitienne",
    "haitien",
    "ayisyen",
    "haiti",
    "ayiti",
    "cuisine haitienne",
    "haitian cuisine",
    "manje ayisyen",
    "comida haitiana",
  ],
  pizza: ["pizza", "pizzas", "pitza"],
  burger: ["burger", "burgers"],
  chicken: ["chicken", "poulet", "poul", "pollo"],
  seafood: ["seafood", "fruits de mer", "fwidme", "mariscos"],
  sandwich: ["sandwich", "sandwiches", "sandwitch", "sandwichs"],
  dessert: ["dessert", "desserts", "dese", "postres"],
  beverage: ["beverage", "beverages", "boisson", "boissons", "bwason", "bebida", "bebidas"],
  griot: ["griot"],
  "diri-kole": ["diri kole", "diri kole ak pwa", "riz colle", "diri ak pwa"],
  "soup-joumou": ["soup joumou", "soupe joumou", "joumou"],
  bannann: ["bannann", "banane", "bananes", "plantain", "plantains", "bananes pesees", "bannann peze"],
  tassot: ["tassot", "taso"],
  "poul-kreyol": ["poul kreyol", "poulet creole", "poule kreyol"],
  lalo: ["lalo"],
  dominican: ["dominican", "dominicaine", "dominicano", "dominicana"],
  jamaican: ["jamaican", "jamaicaine", "jamaica"],
  mexican: ["mexican", "mexicaine", "mexicano", "tacos", "taco"],
  american: ["american", "americaine"],
  french: ["french", "francaise", "francais"],
};

const ALIAS_TO_SLUG = new Map<string, string>();
for (const [slug, aliases] of Object.entries(CUISINE_ALIASES)) {
  ALIAS_TO_SLUG.set(normalizeCuisineText(slug), slug);
  for (const alias of aliases) ALIAS_TO_SLUG.set(normalizeCuisineText(alias), slug);
}

/** Whole-phrase match so "Fruits" does not become "fruits de mer" / seafood. */
export function cuisinePhraseIncludes(haystack: string, phrase: string): boolean {
  const hay = normalizeCuisineText(haystack);
  const needle = normalizeCuisineText(phrase);
  if (!hay || !needle) return false;
  if (hay === needle) return true;
  return ` ${hay} `.includes(` ${needle} `);
}

export function canonicalCuisineSlug(value: string | null | undefined): string | null {
  const normalized = normalizeCuisineText(value);
  if (!normalized) return null;
  if (ALIAS_TO_SLUG.has(normalized)) return ALIAS_TO_SLUG.get(normalized)!;
  let best: { slug: string; length: number } | null = null;
  for (const [alias, slug] of ALIAS_TO_SLUG) {
    if (alias.length < 4) continue;
    // Only match when the stored text contains the alias as a whole phrase.
    // The reverse check (alias contains the user's short label) misclassified
    // "Fruits" as seafood and "Créole" as poul-kreyol.
    if (!cuisinePhraseIncludes(normalized, alias)) continue;
    if (!best || alias.length > best.length) best = { slug, length: alias.length };
  }
  return best?.slug ?? null;
}

export function expandCuisineSearchTokens(query: string | null | undefined): string[] {
  const raw = String(query || "").trim();
  if (!raw) return [];
  const normalized = normalizeCuisineText(raw);
  const slug = canonicalCuisineSlug(raw);
  const tokens = new Set<string>([raw, normalized]);
  if (slug) {
    tokens.add(slug);
    for (const alias of CUISINE_ALIASES[slug] || []) tokens.add(alias);
  }
  for (const part of normalized.split(" ").filter((p) => p.length >= 3)) tokens.add(part);
  return Array.from(tokens).filter(Boolean);
}

export function textMatchesCuisineQuery(haystack: string | null | undefined, query: string | null | undefined): boolean {
  const needle = normalizeCuisineText(query);
  const hay = normalizeCuisineText(haystack);
  if (!needle || !hay) return false;
  if (cuisinePhraseIncludes(hay, needle) || cuisinePhraseIncludes(needle, hay)) return true;
  const querySlug = canonicalCuisineSlug(query);
  const haySlug = canonicalCuisineSlug(haystack);
  if (querySlug && haySlug && querySlug === haySlug) return true;
  const tokens = expandCuisineSearchTokens(query).map(normalizeCuisineText).filter((t) => t.length >= 3);
  return tokens.some((token) => cuisinePhraseIncludes(hay, token));
}

export function restaurantMatchesCuisineQuery(input: {
  query: string;
  cuisineTags?: string[] | null;
  name?: string | null;
  description?: string | null;
  dishes?: Array<{ name?: string | null; category?: string | null }>;
}): boolean {
  const query = String(input.query || "").trim();
  if (!query) return true;
  if ((input.cuisineTags || []).some((tag) => textMatchesCuisineQuery(tag, query))) return true;
  if (textMatchesCuisineQuery(input.name, query)) return true;
  if (textMatchesCuisineQuery(input.description, query)) return true;
  return (input.dishes || []).some(
    (dish) => textMatchesCuisineQuery(dish.name, query) || textMatchesCuisineQuery(dish.category, query),
  );
}

export function dishMatchesCuisineQuery(
  dish: { name?: string | null; category?: string | null },
  query: string,
  restaurantMatchedByCuisine: boolean,
): boolean {
  if (!query) return true;
  if (textMatchesCuisineQuery(dish.name, query) || textMatchesCuisineQuery(dish.category, query)) return true;
  // Cuisine-group filters keep the restaurant's other dishes visible.
  return restaurantMatchedByCuisine && !looksLikeDishNameQuery(query);
}

export function looksLikeDishNameQuery(query: string): boolean {
  const slug = canonicalCuisineSlug(query);
  if (!slug) return normalizeCuisineText(query).split(" ").length >= 2 || normalizeCuisineText(query).length >= 8;
  const dishGroupSlugs = new Set([
    "griot",
    "diri-kole",
    "soup-joumou",
    "bannann",
    "tassot",
    "poul-kreyol",
    "lalo",
  ]);
  return dishGroupSlugs.has(slug);
}

export function cuisineSearchLikePatterns(query: string | null | undefined): string[] {
  const patterns = new Set<string>();
  for (const token of expandCuisineSearchTokens(query)) {
    const trimmed = String(token || "").trim();
    if (trimmed.length < 3) continue;
    patterns.add(`%${trimmed.replace(/[%_]/g, "")}%`);
  }
  return Array.from(patterns);
}

export function canonicalizeCuisineTags(tags: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const trimmed = String(tag || "").trim();
    if (!trimmed) continue;
    const slug = canonicalCuisineSlug(trimmed);
    for (const value of [slug, trimmed]) {
      if (!value) continue;
      const key = normalizeCuisineText(value);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(value);
    }
  }
  return out.slice(0, 12);
}
