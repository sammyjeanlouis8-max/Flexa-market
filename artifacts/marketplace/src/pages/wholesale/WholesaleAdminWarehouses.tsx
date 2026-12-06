import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/contexts/auth";
import { fetchWarehouses, patchWarehouse, type WholesaleWarehouse } from "@/lib/wholesaleApi";

type Filter = "pending" | "verified" | "rejected" | "all";

export default function WholesaleAdminWarehouses() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [filter, setFilter] = useState<Filter>("pending");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return fetchWarehouses({
      admin: true,
      verified: false,
      status: filter === "all" ? undefined : filter,
    })
      .then((rows) => setWarehouses(rows))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (w: WholesaleWarehouse, verificationStatus: "verified" | "rejected") => {
    if (!user?.isSuperAdmin) {
      setError(t("wholesale.superAdminOnly", { defaultValue: "Super Admin only can verify depots." }));
      return;
    }
    setBusyId(w.id);
    setError(null);
    setNotice(null);
    try {
      await patchWarehouse(w.id, {
        verificationStatus,
        rejectionReason: verificationStatus === "rejected" ? "Failed verification review" : null,
      });
      setNotice(
        verificationStatus === "verified"
          ? t("wholesale.depotVerified", { defaultValue: `Verified ${w.name}` })
          : t("wholesale.depotRejected", { defaultValue: `Rejected ${w.name}` }),
      );
      await load();
    } catch (err: any) {
      setError(err?.message || "Update failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.adminDepots", { defaultValue: "Admin · depots" })}
        subtitle={t("wholesale.adminDepotsSubtitle", {
          defaultValue: "Verify warehouse ownership by country — Super Admin.",
        })}
      >
        <div className="mb-3 flex flex-wrap gap-2" data-testid="wholesale-admin-depot-filters">
          {(["pending", "verified", "rejected", "all"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold capitalize ${
                filter === f
                  ? "bg-[hsl(152,55%,28%)] text-white"
                  : "border border-border bg-white text-muted-foreground"
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {notice ? (
          <p className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : warehouses.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noDepotsFilter", { defaultValue: "No depots in this filter" })}
            body={t("wholesale.noDepotsFilterBody", {
              defaultValue: "Pending seller warehouses will appear here for verification.",
            })}
          />
        ) : (
          <div className="space-y-2">
            {warehouses.map((w) => (
              <div
                key={w.id}
                className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]"
                data-testid={`admin-warehouse-${w.id}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">{w.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {w.sellerName || `Seller #${w.sellerId}`} · {w.city}, {w.country}
                    </p>
                    {w.address ? <p className="mt-0.5 text-xs text-muted-foreground">{w.address}</p> : null}
                    <p className="mt-1 text-[11px] font-bold uppercase tracking-wide text-[hsl(152,45%,28%)]">
                      {w.verificationStatus}
                    </p>
                  </div>
                  <Link
                    href={`/wholesale/stores/${w.sellerId}`}
                    className="text-xs font-semibold text-[hsl(152,55%,28%)] underline"
                  >
                    Store
                  </Link>
                </div>
                {w.verificationStatus === "pending" ? (
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === w.id}
                      onClick={() => void setStatus(w, "verified")}
                      className="rounded-xl bg-[hsl(152,55%,28%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                      data-testid={`admin-warehouse-verify-${w.id}`}
                    >
                      {busyId === w.id ? "…" : t("wholesale.verify", { defaultValue: "Verify" })}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === w.id}
                      onClick={() => void setStatus(w, "rejected")}
                      className="rounded-xl border border-red-300 bg-white px-3 py-2 text-xs font-bold text-red-700 disabled:opacity-50"
                      data-testid={`admin-warehouse-reject-${w.id}`}
                    >
                      {t("wholesale.reject", { defaultValue: "Reject" })}
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
