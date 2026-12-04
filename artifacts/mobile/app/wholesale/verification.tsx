import React from "react";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { SellerNativeVerification } from "@/components/seller/SellerNativeVerification";
import { useLanguage } from "@/context/LanguageContext";

export default function WholesaleVerificationScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_verificationTitle")} subtitle={t("wholesale_verificationSubtitle")}>
        <SellerNativeVerification module="wholesale" />
      </WholesaleShell>
    </WholesaleGate>
  );
}
