/**
 * Native homepage cuisine tiles + hero destinations for Flexa Restaurant.
 * Cuisine filters map to API `cuisine` query — no fake restaurants.
 */

export type RestaurantHomeCuisine = {
  slug: string;
  labelKey: string;
  fallback: string;
  image: string;
  cuisineQuery: string;
};

export const RESTAURANT_HOME_CUISINES: RestaurantHomeCuisine[] = [
  {
    slug: "all",
    labelKey: "restaurant_cuisineAll",
    fallback: "Tout",
    image:
      "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "",
  },
  {
    slug: "haitian",
    labelKey: "restaurant_cuisineHaitian",
    fallback: "Cuisine haïtienne",
    image:
      "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "haitian",
  },
  {
    slug: "pizza",
    labelKey: "restaurant_cuisinePizza",
    fallback: "Pizza",
    image:
      "https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "pizza",
  },
  {
    slug: "burgers",
    labelKey: "restaurant_cuisineBurgers",
    fallback: "Burgers",
    image:
      "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "burger",
  },
  {
    slug: "chicken",
    labelKey: "restaurant_cuisineChicken",
    fallback: "Chicken",
    image:
      "https://images.unsplash.com/photo-1598103442097-8b74394b95c6?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "chicken",
  },
  {
    slug: "seafood",
    labelKey: "restaurant_cuisineSeafood",
    fallback: "Seafood",
    image:
      "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "seafood",
  },
  {
    slug: "sandwiches",
    labelKey: "restaurant_cuisineSandwiches",
    fallback: "Sandwiches",
    image:
      "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "sandwich",
  },
  {
    slug: "desserts",
    labelKey: "restaurant_cuisineDesserts",
    fallback: "Desserts",
    image:
      "https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "dessert",
  },
  {
    slug: "beverages",
    labelKey: "restaurant_cuisineBeverages",
    fallback: "Beverages",
    image:
      "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=400&h=400&q=80",
    cuisineQuery: "beverage",
  },
];

export const RESTAURANT_HERO_SLIDES = [
  {
    id: "discover",
    image:
      "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1600&h=900&q=80",
    headlineKey: "restaurant_heroHeadline",
    accentKey: "restaurant_heroAccent",
    bodyKey: "restaurant_heroSubtitle",
    ctaKey: "restaurant_exploreRestaurants",
    href: "/restaurant/discover",
  },
  {
    id: "haitian",
    image:
      "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1600&h=900&q=80",
    headlineKey: "restaurant_heroHeadlineHaitian",
    accentKey: "restaurant_heroAccentHaitian",
    bodyKey: "restaurant_heroSubtitleHaitian",
    ctaKey: "restaurant_browseHaitian",
    href: "/restaurant/discover?cuisine=haitian",
  },
  {
    id: "list",
    image:
      "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1600&h=900&q=80",
    headlineKey: "restaurant_heroHeadlineList",
    accentKey: "restaurant_heroAccentList",
    bodyKey: "restaurant_heroSubtitleList",
    ctaKey: "restaurant_addRestaurant",
    href: "/restaurant/add",
  },
] as const;
