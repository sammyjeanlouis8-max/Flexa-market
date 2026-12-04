import React from "react";
import { ModuleHub } from "@/components/modules/ModuleHub";

export default function ServicesHubScreen() {
  return (
    <ModuleHub
      testID="services-hub"
      title="Flexa Services"
      subtitle="Professional and Digital Services — register, publish services, receive requests in Messages, verify identity when required."
      actions={[
        {
          label: "Browse services",
          icon: "briefcase",
          primary: true,
          href: "/search",
          params: { category: "services" },
          testID: "services-browse",
        },
        {
          label: "Digital / tech services",
          icon: "monitor",
          href: "/search",
          params: { category: "services", q: "digital" },
          testID: "services-digital",
        },
        {
          label: "Register / add service",
          icon: "plus-circle",
          href: "/sell",
          params: { categorySlug: "services" },
          testID: "services-sell",
        },
        {
          label: "Customer requests (Inbox)",
          icon: "message-circle",
          href: "/inbox",
          testID: "services-inbox",
        },
        {
          label: "Identity verification",
          icon: "shield",
          href: "/kyc",
          testID: "services-kyc",
        },
        {
          label: "Jobs board",
          icon: "clipboard",
          href: "/jobs",
          testID: "services-jobs",
        },
        {
          label: "Subscription",
          icon: "award",
          href: "/subscription",
          testID: "services-subscription",
        },
      ]}
      notes={[
        "Home-visit and GPS filters use listing city + marketplace country.",
        "KYC uploads use camera/library pickers; confidential docs are not shown in public galleries.",
      ]}
    />
  );
}
