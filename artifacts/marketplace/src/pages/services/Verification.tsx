import { useTranslation } from "react-i18next";
import { ServicesPageGate } from "@/components/services/ServicesPageGate";
import { ServicesShell } from "@/components/services/ServicesShell";
import { StripeConnectPanel } from "@/components/payments/SellerPayoutPanels";
import { SellerIdentityForm } from "@/components/seller/SellerIdentityForm";

export default function ServicesVerificationPage() {
  const { t } = useTranslation();
  return (
    <ServicesPageGate requireAuth>
      <ServicesShell
        title={t("sellerVerification.servicesTitle", { defaultValue: "Provider identity verification" })}
        subtitle={t("sellerVerification.servicesSubtitle", {
          defaultValue:
            "Reuse your Flexa identity when already verified. Digital providers do not need a shop address or GPS. Stripe payout verification stays separate.",
        })}
      >
        <div className="space-y-6">
          <SellerIdentityForm module="services" />
          <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
            <h3 className="text-sm font-bold">
              {t("services.payoutsTitle", { defaultValue: "Payouts" })}
            </h3>
            <p className="mt-1 mb-3 text-xs text-muted-foreground">
              {t("services.payoutsHint", {
                defaultValue: "Connect Stripe to receive Services payouts when eligible. KYC for payouts is independent of identity verification.",
              })}
            </p>
            <StripeConnectPanel />
          </div>
        </div>
      </ServicesShell>
    </ServicesPageGate>
  );
}
