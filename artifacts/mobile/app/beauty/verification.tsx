import React from "react";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { SellerNativeVerification } from "@/components/seller/SellerNativeVerification";
import { useLanguage } from "@/context/LanguageContext";

/** Centralized provider identity verification for Séduire Beauty / Barbershop. */
export default function BeautyVerificationScreen() {
  const { t } = useLanguage();
  return (
    <BeautyShell
      title={t("beauty_verificationTitle") || "Provider identity verification"}
      subtitle={
        t("beauty_verificationSubtitle") ||
        "Required before activation. Commercial documents are optional by country."
      }
    >
      <SellerNativeVerification module="beauty" />
    </BeautyShell>
  );
}
