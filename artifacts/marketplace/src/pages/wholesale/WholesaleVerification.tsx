import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";

export default function WholesaleVerification() {
  const { t } = useTranslation();
  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.verificationTitle", { defaultValue: "Verification" })}
        subtitle={t("wholesale.verificationSubtitle", {
          defaultValue: "Submit warehouse and business documents for review.",
        })}
      >
        <WholesaleEmpty
          title={t("wholesale.verificationEmptyTitle", {
            defaultValue: "Complete verification from your depot",
          })}
          body={t("wholesale.verificationEmptyBody", {
            defaultValue:
              "Verification status comes from your warehouse records. Demo pending states are not shown.",
          })}
          action={
            <div className="flex flex-col gap-2">
              <Link href="/wholesale/seller/warehouse" className="text-sm font-semibold underline">
                {t("wholesale.openDepot", { defaultValue: "Open my depot" })}
              </Link>
              <Link href="/wholesale/seller/documents" className="text-sm font-semibold underline">
                {t("wholesale.openDocuments", { defaultValue: "Open documents" })}
              </Link>
            </div>
          }
        />
      </WholesaleShell>
    </WholesalePageGate>
  );
}
