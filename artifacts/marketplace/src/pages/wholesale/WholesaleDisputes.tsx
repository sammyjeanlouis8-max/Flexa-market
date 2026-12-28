import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleDisputes } from "@/lib/wholesaleApi";

type Row = Awaited<ReturnType<typeof fetchWholesaleDisputes>>[number];

export default function WholesaleDisputes() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchWholesaleDisputes());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load disputes");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.disputesTitle", { defaultValue: "Disputes" })}
        subtitle={t("wholesale.disputesSubtitle", {
          defaultValue: "Order disputes you opened or received",
        })}
      >
        {error && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 2 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.disputesEmptyTitle", { defaultValue: "No open disputes" })}
            body={t("wholesale.disputesEmptyBody", {
              defaultValue: "Dispute records appear here only when submitted.",
            })}
            action={
              <Link href="/wholesale/orders" className="text-sm font-semibold underline">
                {t("wholesale.viewOrders", { defaultValue: "View orders" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <WholesaleListCard
                key={row.id}
                href={row.orderId ? `/wholesale/orders/${row.orderId}` : "/wholesale/disputes"}
                title={row.reason?.slice(0, 80) || `Dispute #${row.id}`}
                meta={[row.status, new Date(row.createdAt).toLocaleString()].join(" · ")}
                badge={row.status}
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
