/**
 * Homepage category tiles for Flexa Wholesale native.
 * Slugs map to WHOLESALE_CATEGORIES / API `category` filters — no fake products.
 */

export type WholesaleHomeCategory = {
  slug: string;
  labelKey: string;
  fallback: string;
  image: string;
  href: string;
};

export const WHOLESALE_HOME_CATEGORIES: WholesaleHomeCategory[] = [
  {
    slug: "food-beverages",
    labelKey: "wholesale_catFood",
    fallback: "Food & Beverages",
    image: "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/food-beverages",
  },
  {
    slug: "beauty-personal-care",
    labelKey: "wholesale_catBeauty",
    fallback: "Beauty & Personal Care",
    image: "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/beauty-personal-care",
  },
  {
    slug: "electronics-accessories",
    labelKey: "wholesale_catElectronics",
    fallback: "Electronics & Accessories",
    image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/electronics-accessories",
  },
  {
    slug: "clothing-footwear",
    labelKey: "wholesale_catApparel",
    fallback: "Apparel",
    image: "https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/clothing-footwear",
  },
  {
    slug: "construction-hardware",
    labelKey: "wholesale_catConstruction",
    fallback: "Construction Materials",
    image: "https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/construction-hardware",
  },
  {
    slug: "household-cleaning",
    labelKey: "wholesale_catHome",
    fallback: "Home & Living",
    image: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/household-cleaning",
  },
  {
    slug: "office-school",
    labelKey: "wholesale_catOffice",
    fallback: "Office Supplies",
    image: "https://images.unsplash.com/photo-1452860606245-08befc0ff44b?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/office-school",
  },
  {
    slug: "automotive-parts",
    labelKey: "wholesale_catAuto",
    fallback: "Auto Parts",
    image: "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/automotive-parts",
  },
];

export const WHOLESALE_HERO_SLIDES = [
  {
    id: "bulk",
    image: require("../assets/wholesale/hero-warehouse.jpg"),
    headlineKey: "wholesale_heroHeadline",
    accentKey: "wholesale_heroHeadlineAccent",
    bodyKey: "wholesale_heroSubtitle",
    ctaKey: "wholesale_exploreProducts",
    href: "/wholesale/search",
  },
] as const;
