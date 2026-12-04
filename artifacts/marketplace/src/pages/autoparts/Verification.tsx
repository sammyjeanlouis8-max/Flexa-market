import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { SellerIdentityForm } from "@/components/seller/SellerIdentityForm";

export default function AutopartsVerificationPage() {
  const { t } = useTranslation();
  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("sellerVerification.autopartsTitle", { defaultValue: "Seller identity verification" })}
        subtitle={t("sellerVerification.autopartsSubtitle", {
          defaultValue: "Required for Flexa Autoparts sellers. Business documents are optional.",
        })}
      >
        <SellerIdentityForm module="autoparts" />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
