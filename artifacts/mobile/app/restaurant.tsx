import React from "react";
import { ModuleHub } from "@/components/modules/ModuleHub";

/**
 * Flexa Restaurant hub — maps to food-agriculture + restaurant-equipment listings.
 * Dedicated menu/dish/reservation APIs do not exist in this repo (web is category-only).
 */
export default function RestaurantHubScreen() {
  return (
    <ModuleHub
      testID="restaurant-hub"
      title="Flexa Restaurant"
      subtitle="Find nearby food sellers and restaurant suppliers in your marketplace country. Message sellers to order; dish menus use product listings."
      actions={[
        {
          label: "Nearby food & restaurants",
          icon: "map-pin",
          primary: true,
          href: "/search",
          params: { category: "food-agriculture" },
          testID: "restaurant-browse-food",
        },
        {
          label: "Restaurant equipment",
          icon: "tool",
          href: "/search",
          params: { category: "office-business", q: "restaurant" },
          testID: "restaurant-browse-equipment",
        },
        {
          label: "Register / add menu item",
          icon: "plus-circle",
          href: "/sell",
          params: { categorySlug: "food-agriculture" },
          testID: "restaurant-sell",
        },
        {
          label: "My listings (seller)",
          icon: "list",
          href: "/my-listings",
          testID: "restaurant-my-listings",
        },
        {
          label: "Orders",
          icon: "package",
          href: "/orders",
          testID: "restaurant-orders",
        },
        {
          label: "Message customers",
          icon: "message-circle",
          href: "/inbox",
          testID: "restaurant-inbox",
        },
      ]}
      notes={[
        "Open/closed hours and dish schedules are listing description fields until a dedicated restaurant API ships.",
        "Checkout uses Stripe card for physical goods — no Wallet.",
        "Website parity: category search, not a separate restaurant backend.",
      ]}
    />
  );
}
