import { useTranslation } from "react-i18next";
import { BeautyPageGate } from "@/components/beauty/BeautyPageGate";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { SellerIdentityForm } from "@/components/seller/SellerIdentityForm";

export default function BeautyVerificationPage() {
  const { t } = useTranslation();
  return (
    <BeautyPageGate requireAuth>
      <BeautyShell
        title={t("sellerVerification.beautyTitle", {
          defaultValue: "Provider identity verification",
        })}
        subtitle={t("sellerVerification.beautySubtitle", {
          defaultValue:
            "Required for Séduire Beauty Studio and Barbershop providers. Commercial documents are optional by country.",
        })}
      >
        <SellerIdentityForm module="beauty" />
      </BeautyShell>
    </BeautyPageGate>
  );
}
