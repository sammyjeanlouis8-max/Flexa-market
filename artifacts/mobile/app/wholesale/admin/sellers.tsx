import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleAdminSellersScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_adminSellers")}
      subtitle={t("wholesale_adminSubtitle")}
      items={[]}
      empty={"No seller metrics yet"}
      emptyBody={"Seller administration uses live accounts. Fabricated live counts are removed."}
    />
  );
}
