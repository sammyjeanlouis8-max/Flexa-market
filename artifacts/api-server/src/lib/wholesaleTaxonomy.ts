/**
 * Flexa Wholesale B2B category taxonomy (bulk / depot purchasing).
 * Canonical names are stored on products; slugs + aliases used for filters.
 */

export type WholesaleCategoryDef = {
  slug: string;
  name: string;
  /** Legacy / free-text values that map into this category */
  aliases: string[];
  subcategories: string[];
};

export const WHOLESALE_CATEGORIES: readonly WholesaleCategoryDef[] = [
  {
    slug: "food-beverages",
    name: "Food & Beverages",
    aliases: ["food", "food & grocery", "food-grocery", "beverages", "grocery", "drinks"],
    subcategories: [
      "Rice & Grains",
      "Cooking Oils",
      "Canned & Dry Goods",
      "Snacks & Confectionery",
      "Soft Drinks & Juice",
      "Water & Beverages",
      "Dairy & Alternatives",
    ],
  },
  {
    slug: "agriculture-fresh",
    name: "Agriculture & Fresh Produce",
    aliases: ["agriculture", "fresh produce", "produce", "farm", "agri"],
    subcategories: ["Fresh Fruits", "Fresh Vegetables", "Roots & Tubers", "Herbs & Spices", "Livestock Feed"],
  },
  {
    slug: "clothing-footwear",
    name: "Clothing & Footwear",
    aliases: ["clothing", "apparel", "footwear", "shoes", "fashion", "garments"],
    subcategories: ["Men's Apparel", "Women's Apparel", "Kids & Baby", "Footwear", "Uniforms & Workwear"],
  },
  {
    slug: "beauty-personal-care",
    name: "Beauty & Personal Care",
    aliases: ["beauty", "personal care", "cosmetics", "toiletries"],
    subcategories: ["Hair Care", "Skin Care", "Fragrance", "Bath & Body", "Oral Care"],
  },
  {
    slug: "electronics-accessories",
    name: "Electronics & Accessories",
    aliases: ["electronics", "phones", "accessories", "gadgets"],
    subcategories: ["Phones & Tablets", "Audio", "Chargers & Cables", "Computers", "Smart Home"],
  },
  {
    slug: "household-cleaning",
    name: "Household & Cleaning Supplies",
    aliases: ["household", "cleaning", "home supplies", "detergents"],
    subcategories: ["Laundry", "Dish & Kitchen", "Surface Cleaners", "Paper Goods", "Home Essentials"],
  },
  {
    slug: "construction-hardware",
    name: "Construction Materials & Hardware",
    aliases: ["construction", "building", "hardware", "building materials"],
    subcategories: ["Cement & Aggregates", "Lumber & Boards", "Paint & Finishes", "Tools", "Plumbing & Electrical"],
  },
  {
    slug: "automotive-parts",
    name: "Automotive & Spare Parts",
    aliases: ["automotive", "auto parts", "spare parts", "car parts", "autoparts"],
    subcategories: ["Engine & Fluids", "Brakes & Suspension", "Filters", "Batteries", "Body & Accessories"],
  },
  {
    slug: "industrial-equipment",
    name: "Industrial Equipment",
    aliases: ["industrial", "equipment", "machinery", "tools industrial"],
    subcategories: ["Power Tools", "Generators", "Safety Gear", "Warehouse Equipment", "Machinery Parts"],
  },
  {
    slug: "packaging-supplies",
    name: "Packaging & Supplies",
    aliases: ["packaging", "packing", "shipping supplies"],
    subcategories: ["Cartons & Boxes", "Bags & Films", "Tape & Labels", "Pallets & Crates", "Food Packaging"],
  },
  {
    slug: "office-school",
    name: "Office & School Supplies",
    aliases: ["office", "school", "stationery", "office supplies"],
    subcategories: ["Paper & Notebooks", "Writing Instruments", "Filing", "Printer Supplies", "Classroom Kits"],
  },
  {
    slug: "health-medical",
    name: "Health & Medical Supplies",
    aliases: ["health", "medical", "pharmacy supplies", "first aid"],
    subcategories: ["First Aid", "PPE & Masks", "Hygiene", "OTC Consumables", "Clinic Supplies"],
  },
  {
    slug: "restaurant-supplies",
    name: "Restaurant Supplies",
    aliases: ["restaurant", "catering supplies", "foodservice", "kitchen supplies"],
    subcategories: [
      "Commercial Kitchen Equipment",
      "Foodservice Disposables",
      "Bulk Spices & Sauces",
      "Catering & Buffet Gear",
      "Beverage Dispensers",
    ],
  },
] as const;

export type WholesaleCategorySlug = (typeof WHOLESALE_CATEGORIES)[number]["slug"];

function norm(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function findWholesaleCategory(slugOrName: string | undefined | null): WholesaleCategoryDef | undefined {
  if (!slugOrName) return undefined;
  const raw = String(slugOrName).trim();
  if (!raw) return undefined;
  const n = norm(raw);
  return WHOLESALE_CATEGORIES.find((c) => {
    if (c.slug === raw || norm(c.name) === n) return true;
    if (c.aliases.some((a) => norm(a) === n || a === raw)) return true;
    // "Food & Beverages > Rice" / "Food & Beverages|Rice"
    const main = raw.split(/[>|/]/)[0]?.trim() ?? raw;
    return norm(main) === norm(c.name) || c.slug === main || c.aliases.some((a) => norm(a) === norm(main));
  });
}

/** Canonical display name to persist on products (main category only). */
export function canonicalizeWholesaleCategory(raw: string | undefined | null): string | null {
  const found = findWholesaleCategory(raw);
  if (found) return found.name;
  const cleaned = String(raw ?? "").trim().slice(0, 80);
  return cleaned || null;
}

/** Values that should match a category filter (slug, name, aliases, legacy). */
export function wholesaleCategoryMatchKeys(slugOrName: string): string[] {
  const cat = findWholesaleCategory(slugOrName);
  if (!cat) {
    const cleaned = String(slugOrName ?? "").trim();
    return cleaned ? [cleaned] : [];
  }
  const keys = new Set<string>([cat.slug, cat.name, ...cat.aliases]);
  return [...keys];
}

/**
 * Hide QA / synthetic test listings from the public catalog without deleting rows.
 * Owners still see theirs via mine=1; staff audits use ?admin=1.
 */
export function isWholesaleQaListing(input: {
  title?: string | null;
  description?: string | null;
  sellerName?: string | null;
  sku?: string | null;
}): boolean {
  const title = String(input.title ?? "").trim();
  const seller = String(input.sellerName ?? "").trim();
  const desc = String(input.description ?? "").trim();
  const sku = String(input.sku ?? "").trim();
  const blob = `${title}\n${seller}\n${desc}\n${sku}`;

  if (/^QA[-_\s]/i.test(title)) return true;
  if (/^QA[-_\s]/i.test(seller)) return true;
  if (/\bQA[-_]?ISO\b/i.test(blob)) return true;
  if (/\bQA\s*Seller\b/i.test(blob)) return true;
  if (/\bQA[-_]?WH\b/i.test(blob)) return true;
  if (/\bQA\s*probe\b/i.test(blob)) return true;
  if (/\b(test|dummy|fake)\s+(listing|product|seller)\b/i.test(blob)) return true;
  if (/^seed[-_]/i.test(title)) return true;
  if (/^ISO-\d+/i.test(title)) return true;
  return false;
}

export function findWholesaleSubcategory(
  categorySlugOrName: string | undefined | null,
  sub: string | undefined | null,
): string | null {
  const cat = findWholesaleCategory(categorySlugOrName);
  if (!cat || !sub) return null;
  const n = norm(sub);
  const hit = cat.subcategories.find((s) => norm(s) === n);
  return hit ?? null;
}
