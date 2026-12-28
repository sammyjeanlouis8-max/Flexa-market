import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { SellerIdentityForm } from "@/components/seller/SellerIdentityForm";

export default function WholesaleVerification() {
  const { t } = useTranslation();
  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.verificationTitle", { defaultValue: "Seller verification" })}
        subtitle={t("wholesale.verificationSubtitle", {
          defaultValue: "Mandatory identity verification. Commercial documents are optional by country.",
        })}
      >
        <SellerIdentityForm module="wholesale" />
      </WholesaleShell>
    </WholesalePageGate>
  );
}
