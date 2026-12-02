import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleListCard, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleInquiries, type WholesaleInquiry } from "@/lib/wholesaleApi";

export default function WholesaleSellerInquiries() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WholesaleInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWholesaleInquiries("seller")
      .then((list) => {
        if (!cancelled) {
          setRows(list);
          setError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setRows([]);
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.sellerInquiriesTitle", { defaultValue: "Inbound chats" })}
        subtitle={t("wholesale.sellerInquiriesSubtitle")}
      >
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noSellerInquiries", { defaultValue: "No inbound chats yet" })}
            body={t("wholesale.noSellerInquiriesBody", {
              defaultValue: "When buyers message your listings, inquiries appear here.",
            })}
            action={
              <Link href="/wholesale/seller" className="text-sm font-semibold underline">
                {t("wholesale.myListings", { defaultValue: "My listings" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((q) => (
              <WholesaleListCard
                key={q.id}
                href={q.conversationId ? `/messages/${q.conversationId}` : "/messages"}
                title={q.productTitle || "Wholesale inquiry"}
                meta={`×${q.qty} · ${new Date(q.createdAt).toLocaleString()}`}
                badge={q.status}
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
