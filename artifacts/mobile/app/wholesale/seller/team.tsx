import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleSellerTeamScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_teamTitle")}
      subtitle={t("wholesale_teamSubtitle")}
      items={[]}
      empty={"No team members yet"}
      emptyBody={"Team management will list real staff accounts when enabled. Placeholder members are removed."}
    />
  );
}
