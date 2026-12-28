import React from "react";
import { ServicesShell } from "@/components/services/ServicesShell";
import { SellerNativeVerification } from "@/components/seller/SellerNativeVerification";
import { useLanguage } from "@/context/LanguageContext";

/** Centralized provider identity verification (shared with Wholesale / Autoparts / Beauty). */
export default function ServicesVerificationScreen() {
  const { t } = useLanguage();
  return (
    <ServicesShell
      title={t("services_verificationTitle") || "Provider identity verification"}
      subtitle={
        t("services_verificationSubtitle") ||
        "Required before activation. Commercial documents are optional by country."
      }
    >
      <SellerNativeVerification module="services" />
    </ServicesShell>
  );
}
