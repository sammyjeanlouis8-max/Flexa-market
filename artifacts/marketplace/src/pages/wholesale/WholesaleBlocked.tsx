import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleBlocks } from "@/lib/wholesaleApi";

type Row = Awaited<ReturnType<typeof fetchWholesaleBlocks>>[number];

export default function WholesaleBlocked() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchWholesaleBlocks());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load blocks");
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
        title={t("wholesale.blockedTitle", { defaultValue: "Blocked" })}
        subtitle={t("wholesale.blockedSubtitle", {
          defaultValue: "Sellers you blocked from wholesale chat",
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
            title={t("wholesale.blockedEmptyTitle", { defaultValue: "No blocked sellers" })}
            body={t("wholesale.blockedEmptyBody", {
              defaultValue: "Sellers you block from wholesale chat appear here.",
            })}
            action={
              <Link href="/wholesale" className="text-sm font-semibold underline">
                {t("wholesale.backCatalog", { defaultValue: "Back to catalog" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <WholesaleListCard
                key={row.id}
                href={`/wholesale/stores/${row.blockedId}`}
                title={row.blockedName || `User #${row.blockedId}`}
                meta={new Date(row.createdAt).toLocaleString()}
                badge="Blocked"
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
