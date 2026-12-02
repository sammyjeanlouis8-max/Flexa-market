import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleSellerAvailabilityScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_availabilityTitle")}
      subtitle={t("wholesale_availabilitySubtitle")}
      items={[]}
      empty={"No availability alerts"}
      emptyBody={"Stock alerts appear from real inventory changes. Placeholder alerts are removed."}
    />
  );
}
