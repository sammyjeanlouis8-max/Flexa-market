import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleSellerTeam } from "@/lib/wholesaleApi";

type Row = Awaited<ReturnType<typeof fetchWholesaleSellerTeam>>[number];

export default function WholesaleSellerTeam() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchWholesaleSellerTeam());
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load team");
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
        title={t("wholesale.teamTitle", { defaultValue: "Team" })}
        subtitle={t("wholesale.teamSubtitle", {
          defaultValue: "Staff invites — access starts after the member accepts",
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
            title={t("wholesale.teamEmptyTitle", { defaultValue: "No team members yet" })}
            body={t("wholesale.teamEmptyBody", {
              defaultValue:
                "Invite staff from the mobile seller app. Invites stay pending until accepted — no inventory access before accept.",
            })}
            action={
              <Link href="/wholesale/seller" className="text-sm font-semibold underline">
                {t("wholesale.backSeller", { defaultValue: "Seller dashboard" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((row) => (
              <WholesaleListCard
                key={row.id}
                href="/wholesale/seller/team"
                title={row.email}
                meta={[row.role, row.status, new Date(row.createdAt).toLocaleString()].join(" · ")}
                badge={row.status}
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
