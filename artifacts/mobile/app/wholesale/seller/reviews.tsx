import { useLanguage } from "@/context/LanguageContext";
import React from "react";
import { WholesaleSimplePage } from "@/components/wholesale/WholesaleSimplePage";

export default function WholesaleSellerReviewsScreen() {
  const { t } = useLanguage();
  return (
    <WholesaleSimplePage
      title={t("wholesale_reviewsTitle")}
      subtitle={t("wholesale_reviewsSubtitle")}
      items={[]}
      empty={t("wholesale_noReviews") || "No reviews yet"}
      emptyBody={
        t("wholesale_noReviewsBody") ||
        "Buyer reviews will appear here when available. Placeholder ratings are not shown."
      }
    />
  );
}
