import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { SellerIdentityForm } from "@/components/seller/SellerIdentityForm";

export default function WholesaleSellerDocuments() {
  const { t } = useTranslation();
  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.documentsTitle", { defaultValue: "Documents" })}
        subtitle={t("wholesale.documentsSubtitle", {
          defaultValue: "Identity required. Commercial documents optional by country.",
        })}
      >
        <p className="mb-4 text-sm text-muted-foreground">
          {t("sellerVerification.documentsHint", {
            defaultValue: "Complete identity verification below. You can also open the dedicated verification page.",
          })}{" "}
          <Link href="/wholesale/verification" className="font-semibold underline">
            {t("wholesale.verificationTitle", { defaultValue: "Seller verification" })}
          </Link>
        </p>
        <SellerIdentityForm module="wholesale" />
      </WholesaleShell>
    </WholesalePageGate>
  );
}
