import React from "react";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { SellerNativeVerification } from "@/components/seller/SellerNativeVerification";
import { useLanguage } from "@/context/LanguageContext";

export default function AutopartsVerificationScreen() {
  const { t } = useLanguage();
  return (
    <AutopartsShell
      title={t("autoparts_verificationTitle") || "Seller identity verification"}
      subtitle={t("autoparts_verificationSubtitle") || "Required identity. Optional business documents by country."}
    >
      <SellerNativeVerification module="autoparts" />
    </AutopartsShell>
  );
}
