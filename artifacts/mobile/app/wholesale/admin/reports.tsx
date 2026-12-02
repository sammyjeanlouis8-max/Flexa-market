import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleAdminReportsScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_adminReports")}
      subtitle={t("wholesale_adminSubtitle")}
      items={[]}
      empty={"No admin reports yet"}
      emptyBody={"Live moderation metrics appear when available. Fabricated chat totals are not shown."}
    />
  );
}
