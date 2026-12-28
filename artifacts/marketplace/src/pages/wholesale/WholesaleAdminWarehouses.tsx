import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/contexts/auth";
import { fetchWarehouses, patchWarehouse, type WholesaleWarehouse } from "@/lib/wholesaleApi";

type Filter =
  | "manual_review"
  | "needs_information"
  | "verified"
  | "rejected"
  | "suspended"
  | "all";

const FILTERS: Filter[] = [
  "manual_review",
  "needs_information",
  "verified",
  "rejected",
  "suspended",
  "all",
];

const ACTIONABLE = new Set([
  "pending",
  "under_review",
  "manual_review",
  "auto_review",
  "needs_information",
  "verified",
  "suspended",
]);

export default function WholesaleAdminWarehouses() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [filter, setFilter] = useState<Filter>("manual_review");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setLoadFailed(false);
    setError(null);
    return fetchWarehouses({
      admin: true,
      verified: false,
      status: filter === "all" ? undefined : filter,
    })
      .then((rows) => setWarehouses(rows))
      .catch((err: Error) => { setLoadFailed(true); setError(err.message); })
      .finally(() => setLoading(false));
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (
    w: WholesaleWarehouse,
    verificationStatus: string,
    rejectionReason?: string | null,
  ) => {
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
        rejectionReason: rejectionReason ?? null,
      });
      setNotice(`${verificationStatus}: ${w.name}`);
      await load();
    } catch (err: any) {
      setError(err?.message || "Update failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesalePageGate requireAuth requireAdmin>
      <WholesaleShell
        title={t("wholesale.adminDepots", { defaultValue: "Admin · depots" })}
        subtitle={t("wholesale.adminDepotsSubtitle", {
          defaultValue: "Worldwide verification · Super Admin · audit logged server-side.",
        })}
      >
        <div className="mb-3 flex flex-wrap gap-2" data-testid="wholesale-admin-depot-filters">
          {FILTERS.map((f) => (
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
          <p role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {loadFailed ? t("wholesale.adminLoadFailed") : error}
            {loadFailed && <button className="ml-3 underline" onClick={() => void load()}>{t("common.retry", "Retry")}</button>}
          </p>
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
        ) : loadFailed ? null : warehouses.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noDepotsFilter", { defaultValue: "No depots in this filter" })}
            body={t("wholesale.noDepotsFilterBody", {
              defaultValue: "Seller warehouses awaiting verification appear here.",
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
                    <p className="font-extrabold text-foreground">{w.name}</p>
                    <p className="text-sm text-muted-foreground">
                      <a href={`/wholesale/stores/${w.sellerId}`} className="font-semibold text-emerald-700">
                        {w.sellerName || `Seller #${w.sellerId}`}
                      </a>
                      {" · "}
                      {w.city}, {w.country}
                    </p>
                    {w.address ? <p className="text-xs text-muted-foreground">{w.address}</p> : null}
                    <p className="mt-1 text-xs font-semibold uppercase text-amber-700">
                      {w.verificationStatus}
                      {w.verificationMethod ? ` · ${w.verificationMethod}` : ""}
                      {w.verificationReason ? ` · ${w.verificationReason}` : ""}
                    </p>
                  </div>
                  {ACTIONABLE.has(String(w.verificationStatus)) ? (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === w.id}
                        data-testid="admin-warehouse-verify"
                        onClick={() => void setStatus(w, "verified")}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === w.id}
                        onClick={() => void setStatus(w, "needs_information", "Additional documents required")}
                        className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 disabled:opacity-60"
                      >
                        Need info
                      </button>
                      <button
                        type="button"
                        disabled={busyId === w.id}
                        data-testid="admin-warehouse-reject"
                        onClick={() => void setStatus(w, "rejected", "Failed verification review")}
                        className="rounded-lg bg-red-100 px-3 py-1.5 text-xs font-bold text-red-700 disabled:opacity-60"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={busyId === w.id}
                        onClick={() => void setStatus(w, "suspended")}
                        className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800 disabled:opacity-60"
                      >
                        Suspend
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
