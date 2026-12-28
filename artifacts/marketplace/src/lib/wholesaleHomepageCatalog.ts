/**
 * Homepage category tiles + promo destinations for Flexa Wholesale desktop.
 * Slugs map to WHOLESALE_CATEGORIES / search filters — no fake catalog.
 */

export type WholesaleHomeCategory = {
  slug: string;
  label: string;
  /** Realistic commercial photo (Unsplash — CDN, no local binary commit). */
  image: string;
  href: string;
};

export const WHOLESALE_HOME_CATEGORIES: WholesaleHomeCategory[] = [
  {
    slug: "food-beverages",
    label: "Food & Beverage",
    image:
      "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/food-beverages",
  },
  {
    slug: "beauty-personal-care",
    label: "Beauty & Personal Care",
    image:
      "https://images.unsplash.com/photo-1556228578-0d85b1a4d571?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/beauty-personal-care",
  },
  {
    slug: "electronics-accessories",
    label: "Electronics & Accessories",
    image:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/electronics-accessories",
  },
  {
    slug: "household-cleaning",
    label: "Home & Living",
    image:
      "https://images.unsplash.com/photo-1555041469-a586c61ea9bc?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/household-cleaning",
  },
  {
    slug: "clothing-footwear",
    label: "Apparel",
    image:
      "https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/clothing-footwear",
  },
  {
    slug: "construction-hardware",
    label: "Building Materials",
    image:
      "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/construction-hardware",
  },
  {
    slug: "office-school",
    label: "Office & School",
    image:
      "https://images.unsplash.com/photo-1452860606245-08befc0ff44b?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/office-school",
  },
  {
    slug: "automotive-parts",
    label: "Auto Parts",
    image:
      "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/automotive-parts",
  },
  {
    slug: "health-medical",
    label: "Health & Medical",
    image:
      "https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/wholesale/categories/health-medical",
  },
];

export const WHOLESALE_HERO_SLIDES = [
  {
    id: "bulk",
    image: "/wholesale/hero-warehouse.jpg",
    headline: "Buy in Bulk at",
    accent: "Wholesale Prices",
    body: "Connect with verified suppliers, warehouses and manufacturers in Haiti and beyond.",
    cta: "Explore Products",
    href: "/wholesale/search",
  },
  {
    id: "depots",
    image: "/wholesale/hero-warehouse.jpg",
    headline: "Verified Depots.",
    accent: "Real Inventory.",
    body: "Only warehouses that pass verification publish live stock to Flexa Wholesale.",
    cta: "Browse Warehouses",
    href: "/wholesale/warehouses",
  },
  {
    id: "chat",
    image: "/wholesale/hero-warehouse.jpg",
    headline: "Negotiate in Chat.",
    accent: "B2B Only.",
    body: "Contact suppliers with product context — no retail cart, no fake discounts.",
    cta: "Start Selling",
    href: "/wholesale/seller",
  },
] as const;
