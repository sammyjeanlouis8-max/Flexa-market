import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleListCard, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleInquiries, type WholesaleInquiry } from "@/lib/wholesaleApi";

export default function WholesaleSellerCustomers() {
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

  const customers = useMemo(() => {
    const map = new Map<number, { buyerId: number; chats: number; lastAt: string; productTitle: string | null }>();
    for (const row of rows) {
      const prev = map.get(row.buyerId);
      if (!prev || row.createdAt > prev.lastAt) {
        map.set(row.buyerId, {
          buyerId: row.buyerId,
          chats: (prev?.chats ?? 0) + 1,
          lastAt: row.createdAt,
          productTitle: row.productTitle,
        });
      } else {
        map.set(row.buyerId, { ...prev, chats: prev.chats + 1 });
      }
    }
    return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }, [rows]);

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.customersTitle", { defaultValue: "Customers" })}
        subtitle={t("wholesale.customersSubtitle", {
          defaultValue: "Buyers who contacted your wholesale listings.",
        })}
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
        ) : customers.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noCustomers", { defaultValue: "No customers yet" })}
            body={t("wholesale.noCustomersBody", {
              defaultValue: "Customer contacts are derived from real buyer inquiries — never demo names.",
            })}
            action={
              <Link href="/wholesale/seller/inquiries" className="text-sm font-semibold underline">
                {t("wholesale.openBuyerChats", { defaultValue: "Open buyer chats" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {customers.map((c) => (
              <WholesaleListCard
                key={c.buyerId}
                href="/messages"
                title={`Buyer #${c.buyerId}`}
                meta={`${c.chats} chat${c.chats === 1 ? "" : "s"} · ${c.productTitle || "Wholesale"} · ${new Date(c.lastAt).toLocaleString()}`}
                badge={t("wholesale.tabInquiries", { defaultValue: "Chat" })}
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
