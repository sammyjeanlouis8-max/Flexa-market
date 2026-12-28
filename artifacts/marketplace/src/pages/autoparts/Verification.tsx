import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { StripeConnectPanel } from "@/components/payments/SellerPayoutPanels";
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
        <div className="space-y-6">
          <SellerIdentityForm module="autoparts" />
          <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
            <h3 className="text-sm font-bold">
              {t("autoparts.payoutsTitle", { defaultValue: "Payouts" })}
            </h3>
            <p className="mt-1 mb-3 text-xs text-muted-foreground">
              {t("autoparts.payoutsHint", {
                defaultValue: "Connect Stripe to receive Autoparts payouts when eligible.",
              })}
            </p>
            <StripeConnectPanel />
          </div>
        </div>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
