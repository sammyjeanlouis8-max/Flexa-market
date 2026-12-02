import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleSellerMediaScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_mediaTitle")}
      subtitle={t("wholesale_mediaSubtitle")}
      items={[]}
      empty={"No media library yet"}
      emptyBody={"Product photos from your listings will appear here. Fabricated image counts are removed."}
    />
  );
}
