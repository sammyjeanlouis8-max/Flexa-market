/**
 * Homepage cuisine tiles + hero destinations for Flexa Restaurant desktop.
 * Cuisine filters map to API `cuisine` query — no fake restaurants.
 * Hero slides are country-aware promotional content (static catalog + i18n).
 */

import type { RestaurantSlide } from "@/components/restaurant/RestaurantHeroCarousel";

export type RestaurantHomeCuisine = {
  slug: string;
  label: string;
  image: string;
  href: string;
};

export const RESTAURANT_HOME_CUISINES: RestaurantHomeCuisine[] = [
  {
    slug: "haitian",
    label: "Haitian Food",
    image:
      "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=haitian",
  },
  {
    slug: "pizza",
    label: "Pizza",
    image:
      "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=pizza",
  },
  {
    slug: "burgers",
    label: "Burgers",
    image:
      "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=burger",
  },
  {
    slug: "chicken",
    label: "Chicken",
    image:
      "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=chicken",
  },
  {
    slug: "seafood",
    label: "Seafood",
    image:
      "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=seafood",
  },
  {
    slug: "sandwiches",
    label: "Sandwiches",
    image:
      "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=sandwich",
  },
  {
    slug: "desserts",
    label: "Desserts",
    image:
      "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=dessert",
  },
  {
    slug: "beverages",
    label: "Beverages",
    image:
      "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=beverage",
  },
];

/** High-quality food photography for hero slides (object-fit cover, no stretch). */
const HERO_IMAGES = {
  haitianPlate:
    "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1600&h=900&q=85",
  grilled:
    "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1600&h=900&q=85",
  dining:
    "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1600&h=900&q=85",
  streetFood:
    "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1600&h=900&q=85",
  caribbean:
    "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=1600&h=900&q=85",
} as const;

/** @deprecated Prefer buildRestaurantHeroSlides — kept for tests/legacy imports. */
export const RESTAURANT_HERO_SLIDES = [
  {
    id: "discover",
    image: HERO_IMAGES.grilled,
    headline: "Discover & Order from",
    accent: "Local Restaurants",
    body: "Find your favorite restaurants, explore menus, order food and support local businesses.",
    cta: "Explore Restaurants",
    href: "/restaurant/discover",
  },
  {
    id: "haitian",
    image: HERO_IMAGES.haitianPlate,
    headline: "Taste Haiti.",
    accent: "Order Nearby.",
    body: "Creole kitchens, street favorites, and family restaurants — order or pick up today.",
    cta: "Browse Haitian Food",
    href: "/restaurant/discover?cuisine=haitian",
  },
  {
    id: "list",
    image: HERO_IMAGES.dining,
    headline: "Cook. List.",
    accent: "Grow Online.",
    body: "Create your restaurant page, publish your menu, and receive orders with zero Flexa commission.",
    cta: "Add Restaurant",
    href: "/restaurant/add",
  },
] as const;

type Translate = (key: string, options?: { defaultValue?: string }) => string;

function normalizeCountry(country?: string | null): string {
  return String(country || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Country-specific promotional hero slides.
 * Copy comes from i18n; images are curated food photography.
 */
export function buildRestaurantHeroSlides(
  t: Translate,
  country?: string | null,
): RestaurantSlide[] {
  const c = normalizeCountry(country);
  const isHaiti = !c || c.includes("haiti") || c === "ht";
  const isDr = c.includes("dominican") || c === "do" || c.includes("republica dominicana");
  const isUs = c.includes("united states") || c === "us" || c === "usa";
  const isCanada = c.includes("canada") || c === "ca";

  const explore = t("restaurant.heroExploreCta", { defaultValue: "Explore Restaurants" });
  const orderNow = t("restaurant.heroOrderNow", { defaultValue: "Order Now" });
  const addRestaurant = t("restaurant.addRestaurant", { defaultValue: "Add Restaurant" });
  const learnMore = t("restaurant.heroLearnMore", { defaultValue: "Learn more" });

  const localSlide: RestaurantSlide = isHaiti
    ? {
        id: "haiti-taste",
        imageUrl: HERO_IMAGES.haitianPlate,
        title: t("restaurant.heroHaitiTitle", { defaultValue: "Taste Haiti." }),
        subtitle: t("restaurant.heroHaitiSubtitle", { defaultValue: "Order Nearby." }),
        description: t("restaurant.heroHaitiBody", {
          defaultValue:
            "Your favorite restaurants, street food and more, with delivery or pickup.",
        }),
        primaryLabel: orderNow,
        secondaryLabel: explore,
        primaryRoute: "/restaurant/discover?cuisine=haitian",
        secondaryRoute: "/restaurant/discover",
      }
    : isDr
      ? {
          id: "dr-taste",
          imageUrl: HERO_IMAGES.caribbean,
          title: t("restaurant.heroDrTitle", { defaultValue: "Taste the Caribbean." }),
          subtitle: t("restaurant.heroDrSubtitle", { defaultValue: "Order Nearby." }),
          description: t("restaurant.heroDrBody", {
            defaultValue: "Local kitchens and favorites near you — delivery or pickup.",
          }),
          primaryLabel: orderNow,
          secondaryLabel: explore,
          primaryRoute: "/restaurant/discover",
          secondaryRoute: "/restaurant/discover",
        }
      : isUs || isCanada
        ? {
            id: "na-local",
            imageUrl: HERO_IMAGES.streetFood,
            title: t("restaurant.heroNaTitle", { defaultValue: "Local flavors." }),
            subtitle: t("restaurant.heroNaSubtitle", { defaultValue: "Order nearby." }),
            description: t("restaurant.heroNaBody", {
              defaultValue: "Discover restaurants and kitchens near you on Flexa Restaurant.",
            }),
            primaryLabel: orderNow,
            secondaryLabel: explore,
            primaryRoute: "/restaurant/discover",
            secondaryRoute: "/restaurant/discover",
          }
        : {
            id: "global-local",
            imageUrl: HERO_IMAGES.grilled,
            title: t("restaurant.heroGlobalTitle", { defaultValue: "Discover & Order from" }),
            subtitle: t("restaurant.heroGlobalSubtitle", { defaultValue: "Local Restaurants" }),
            description: t("restaurant.heroGlobalBody", {
              defaultValue:
                "Find your favorite restaurants, explore menus, and support local businesses.",
            }),
            primaryLabel: orderNow,
            secondaryLabel: explore,
            primaryRoute: "/restaurant/discover",
            secondaryRoute: "/restaurant/discover",
          };

  const discoverSlide: RestaurantSlide = {
    id: "discover",
    imageUrl: HERO_IMAGES.grilled,
    title: t("restaurant.heroDiscoverTitle", { defaultValue: "Discover & Order from" }),
    subtitle: t("restaurant.heroDiscoverSubtitle", { defaultValue: "Local Restaurants" }),
    description: t("restaurant.heroDiscoverBody", {
      defaultValue:
        "Find your favorite restaurants, explore menus, order food and support local businesses.",
    }),
    primaryLabel: explore,
    secondaryLabel: orderNow,
    primaryRoute: "/restaurant/discover",
    secondaryRoute: "/restaurant/discover",
  };

  const listSlide: RestaurantSlide = {
    id: "list",
    imageUrl: HERO_IMAGES.dining,
    title: t("restaurant.heroListTitle", { defaultValue: "Cook. List." }),
    subtitle: t("restaurant.heroListSubtitle", { defaultValue: "Grow Online." }),
    description: t("restaurant.heroListBody", {
      defaultValue:
        "Create your restaurant page, publish your menu, and receive orders with zero Flexa commission.",
    }),
    primaryLabel: addRestaurant,
    secondaryLabel: learnMore,
    primaryRoute: "/restaurant/add",
    secondaryRoute: "/restaurant/discover",
  };

  // Country promo first, then discover + list — unlimited loop via carousel
  if (localSlide.id === "global-local" || localSlide.id === "discover") {
    return [discoverSlide, listSlide];
  }
  return [localSlide, discoverSlide, listSlide];
}
