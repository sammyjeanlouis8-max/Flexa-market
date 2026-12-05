import { Link, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";

export default function WholesaleQuoteDetail() {
  const { t } = useTranslation();
  const [, params] = useRoute("/wholesale/quotes/:id");
  const quoteId = params?.id || "—";

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={`${t("wholesale.quoteTitle", { defaultValue: "Quote" })} #${quoteId}`}
        subtitle={t("wholesale.quoteSubtitle", {
          defaultValue: "Quotes are negotiated in chat — no checkout cart.",
        })}
      >
        <WholesaleEmpty
          title={t("wholesale.quoteUnavailable", { defaultValue: "Quote detail unavailable" })}
          body={t("wholesale.quoteUnavailableBody", {
            defaultValue:
              "Flexa Wholesale does not store fabricated quote ledgers. Continue negotiation in Market chat with the supplier.",
          })}
          action={
            <Link href="/messages" className="text-sm font-semibold underline">
              {t("wholesale.openInbox", { defaultValue: "Open inbox" })}
            </Link>
          }
        />
      </WholesaleShell>
    </WholesalePageGate>
  );
}
