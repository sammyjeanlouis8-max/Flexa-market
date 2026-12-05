import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleListCard, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleInquiries, type WholesaleInquiry } from "@/lib/wholesaleApi";

export default function WholesaleInquiries() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WholesaleInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWholesaleInquiries("buyer")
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
        title={t("wholesale.inquiriesTitle", { defaultValue: "Chat inquiries" })}
        subtitle={t("wholesale.inquiriesSubtitle", {
          defaultValue: "Quote requests — no checkout. Deals close in Market chat.",
        })}
        actions={
          <Link
            href="/messages"
            className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-[12px] font-bold text-[hsl(152,65%,18%)]"
          >
            <MessageCircle className="h-3.5 w-3.5" /> Inbox
          </Link>
        }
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
            title={t("wholesale.noInquiries", { defaultValue: "No inquiries yet" })}
            body={t("wholesale.noInquiriesBody", {
              defaultValue: "Open a wholesale product and message the supplier to start a chat.",
            })}
            action={
              <Link href="/wholesale" className="text-sm font-semibold underline">
                {t("wholesale.backCatalog", { defaultValue: "Back to catalog" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((q) => (
              <WholesaleListCard
                key={q.id}
                href={q.conversationId ? `/messages/${q.conversationId}` : "/messages"}
                title={`${q.productTitle || "Wholesale product"} · ×${q.qty}`}
                meta={new Date(q.createdAt).toLocaleString()}
                badge={q.status}
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
