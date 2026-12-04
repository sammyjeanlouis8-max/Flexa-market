import React from "react";
import { ModuleHub } from "@/components/modules/ModuleHub";

/**
 * Séduire Beauty / Beauty Studio / Barbershop hub.
 * Uses beauty-health + beauty-wellness-services categories (no Séduire-specific API in repo).
 */
export default function BeautyHubScreen() {
  return (
    <ModuleHub
      testID="beauty-hub"
      title="Séduire Beauty"
      subtitle="Beauty Studio and Barbershop providers — browse portfolios as listings, book via messaging, manage services as products."
      actions={[
        {
          label: "Beauty & Health products",
          icon: "heart",
          primary: true,
          href: "/search",
          params: { category: "beauty-health" },
          testID: "beauty-browse-products",
        },
        {
          label: "Salon & barber services",
          icon: "scissors",
          href: "/search",
          params: { category: "services", q: "beauty" },
          testID: "beauty-browse-services",
        },
        {
          label: "Register as provider",
          icon: "user-plus",
          href: "/sell",
          params: { categorySlug: "beauty-health" },
          testID: "beauty-register",
        },
        {
          label: "Add portfolio / service photo",
          icon: "camera",
          href: "/sell",
          params: { categorySlug: "beauty-health" },
          testID: "beauty-portfolio",
        },
        {
          label: "My listings",
          icon: "list",
          href: "/my-listings",
          testID: "beauty-my-listings",
        },
        {
          label: "Appointments via Messages",
          icon: "calendar",
          href: "/inbox",
          testID: "beauty-inbox",
        },
        {
          label: "Subscription",
          icon: "award",
          href: "/subscription",
          testID: "beauty-subscription",
        },
      ]}
      notes={[
        "Native calendar booking API is not present in this repository — appointments are confirmed in chat (same as web).",
        "GPS filtering uses marketplace country + city on listings/search.",
        "Protect identity docs via KYC (/kyc) — documents stay on secure upload paths.",
      ]}
    />
  );
}
