import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";

/**
 * Wholesale is chat-only — closed chats are not verified payments.
 * Never invent revenue, pending payouts, or deal ledgers.
 */
export default function WholesaleSellerEarnings() {
  const { t } = useTranslation();
  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.earningsTitle", { defaultValue: "Earnings" })}
        subtitle={t("wholesale.earningsSubtitle", {
          defaultValue: "Payment tracking is not enabled for Flexa Wholesale.",
        })}
      >
        <WholesaleEmpty
          title={t("wholesale.earningsUntrackedTitle", {
            defaultValue: "Revenue tracking unavailable",
          })}
          body={t("wholesale.earningsUntrackedBody", {
            defaultValue:
              "Buyers negotiate in chat. Closing a conversation does not prove a sale. Flexa Wholesale does not calculate earnings from chats, inquiries, or stock changes.",
          })}
          action={
            <Link href="/wholesale/seller/inquiries" className="text-sm font-semibold underline">
              {t("wholesale.openBuyerChats", { defaultValue: "Open buyer chats" })}
            </Link>
          }
        />
      </WholesaleShell>
    </WholesalePageGate>
  );
}
