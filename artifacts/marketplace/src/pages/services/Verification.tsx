import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesShell } from "@/components/services/ServicesShell";
import { SellerIdentityForm } from "@/components/seller/SellerIdentityForm";

export default function ServicesVerificationPage() {
  const { t } = useTranslation();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title={t("sellerVerification.servicesTitle", {
          defaultValue: "Provider identity verification",
        })}
        subtitle={t("sellerVerification.servicesSubtitle", {
          defaultValue:
            "Required for Flexa Services and Digital Services providers. Commercial documents are optional by country.",
        })}
      >
        <SellerIdentityForm module="services" />
      </ServicesShell>
    </ServicesPageGate>
  );
}
