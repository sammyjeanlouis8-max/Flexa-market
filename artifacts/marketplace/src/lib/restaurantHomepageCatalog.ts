/**
 * Homepage cuisine tiles + hero destinations for Flexa Restaurant desktop.
 * Cuisine filters map to API `cuisine` query — no fake restaurants.
 */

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
      "https://images.unsplash.com/photo-1544145945-f9042533c036?auto=format&fit=crop&w=400&h=400&q=80",
    href: "/restaurant/discover?cuisine=beverage",
  },
];

export const RESTAURANT_HERO_SLIDES = [
  {
    id: "discover",
    image:
      "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1600&h=900&q=80",
    headline: "Discover & Order from",
    accent: "Local Restaurants",
    body: "Find your favorite restaurants, explore menus, order food and support local businesses.",
    cta: "Explore Restaurants",
    href: "/restaurant/discover",
  },
  {
    id: "haitian",
    image:
      "https://images.unsplash.com/photo-1544025162-d76694265947?auto=format&fit=crop&w=1600&h=900&q=80",
    headline: "Taste Haiti.",
    accent: "Order Nearby.",
    body: "Creole kitchens, street favorites, and family restaurants — order or pick up today.",
    cta: "Browse Haitian Food",
    href: "/restaurant/discover?cuisine=haitian",
  },
  {
    id: "list",
    image:
      "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=1600&h=900&q=80",
    headline: "Cook. List.",
    accent: "Grow Online.",
    body: "Create your restaurant page, publish your menu, and receive orders with zero Flexa commission.",
    cta: "Add Restaurant",
    href: "/restaurant/add",
  },
] as const;
