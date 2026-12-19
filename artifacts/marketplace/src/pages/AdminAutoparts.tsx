import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Car, ChevronLeft } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { isAdminUser, isSuperAdminUser } from "@/lib/adminCountryAccess";
import ModulePublicationReviewCounters from "@/components/admin/ModulePublicationReviewCounters";
import AdminModuleModelsPanel from "@/components/admin/AdminModuleModelsPanel";
import {
  decideAutopartsReport,
  decideAutopartsStore,
  fetchAutopartsAdminAudit,
  fetchAutopartsAdminOverview,
  fetchAutopartsAdminReports,
  fetchAutopartsAdminStores,
  type AutopartsAdminOverview,
  type AutopartsStore,
} from "@/lib/autopartsApi";

type Tab = "stats" | "applications" | "models" | "reports" | "audit";

export default function AdminAutoparts() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSa = isSuperAdminUser(user as any);
  const canAdmin = isAdminUser(user as any);
  const [tab, setTab] = useState<Tab>("models");
  const [overview, setOverview] = useState<AutopartsAdminOverview | null>(null);
  const [stores, setStores] = useState<AutopartsStore[]>([]);
  const [reports, setReports] = useState<unknown[]>([]);
  const [audit, setAudit] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("submitted");

  const [unavailable, setUnavailable] = useState<string[]>([]);
  const load = useCallback(async () => {
    if (!isSa) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const failed = new Set<string>();
    const unavailableList = (section: string) => {
      failed.add(section);
      return [];
    };
    try {
      const [ov, rows, reps, logs] = await Promise.all([
        fetchAutopartsAdminOverview(),
        fetchAutopartsAdminStores(statusFilter || undefined),
        fetchAutopartsAdminReports().catch(() => unavailableList("reports")),
        fetchAutopartsAdminAudit().catch(() => unavailableList("audit")),
      ]);
      setOverview(ov);
      setStores(rows);
      setReports(reps);
      setAudit(logs);
      setUnavailable([...failed]);
    } catch (e) {
      setUnavailable(["overview"]);
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, isSa]);

  useEffect(() => {
    if (canAdmin) void load();
  }, [canAdmin, load]);

  async function decide(id: number, decision: string) {
    const notes =
      decision === "reject" || decision === "additional_info" || decision === "suspend"
        ? window.prompt("Notes (required):")?.trim()
        : window.prompt("Notes (optional):")?.trim() || undefined;
    if ((decision === "reject" || decision === "additional_info" || decision === "suspend") && !notes) {
      return;
    }
    setBusy(`${id}-${decision}`);
    try {
      await decideAutopartsStore(id, { decision, notes });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function decideReport(id: number, decision: string) {
    setBusy(`r-${id}-${decision}`);
    try {
      await decideAutopartsReport(id, { decision });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  if (!canAdmin) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <p className="text-sm text-muted-foreground">Admin access required.</p>
      </div>
    );
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "models", label: t("autoparts.models", { defaultValue: "Models" }) },
    ...(isSa
      ? [
          { id: "applications" as const, label: t("autoparts.applications", { defaultValue: "Applications" }) },
          { id: "stats" as const, label: t("autoparts.stats", { defaultValue: "Stats" }) },
          { id: "reports" as const, label: t("autoparts.reports", { defaultValue: "Reports" }) },
          { id: "audit" as const, label: t("autoparts.audit", { defaultValue: "Audit" }) },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-4" data-testid="admin-autoparts-page">
      <Link href="/admin/more" className="inline-flex items-center gap-1 text-sm font-semibold text-[hsl(152,45%,35%)]">
        <ChevronLeft className="h-4 w-4" /> {t("adminNav.more", { defaultValue: "More" })}
      </Link>
      <div className="mt-3 flex items-center gap-2">
        <Car className="h-6 w-6 text-[hsl(152,45%,38%)]" />
        <h1 className="text-2xl font-black tracking-tight">
          {t("autoparts.adminTitle", { defaultValue: "Flexa Autoparts Admin" })}
        </h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("autoparts.adminSubtitle", {
          defaultValue: "Store applications, verification, and catalog oversight.",
        })}
      </p>
      <ModulePublicationReviewCounters module="autoparts" />

      <div className="mt-4 flex gap-1 overflow-x-auto">
        {tabs.map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setTab(tabItem.id)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === tabItem.id
                ? "bg-[hsl(152,45%,38%)] text-white"
                : "border border-[hsl(152,20%,88%)] bg-white"
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {!loading && unavailable.length > 0 && (
        <div role="alert" className="my-3 rounded-xl border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
          Could not refresh {unavailable.join(", ")}. Data may be incomplete.
          <button type="button" className="ml-3 font-semibold underline" onClick={() => void load()}>Retry</button>
        </div>
      )}
      {error && <p className="mt-3 text-sm font-semibold text-[hsl(0,55%,40%)]">{error}</p>}

      {tab === "models" ? (
        <div className="mt-4">
          <AdminModuleModelsPanel module="autoparts" itemLabel="listings" />
        </div>
      ) : unavailable.includes(tab) || unavailable.includes("overview") ? null : loading ? (
        <p className="mt-6 text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
      ) : (
        <div className="mt-4 space-y-3">
          {tab === "stats" && overview && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ["Stores", overview.stores.total],
                ["Approved", overview.stores.approved],
                ["Submitted", overview.stores.submitted],
                ["Suspended", overview.stores.suspended],
                ["Listings", overview.listings.total],
                ["Open requests", overview.requests.open],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-3">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">{label}</p>
                  <p className="mt-1 text-xl font-black">{value}</p>
                </div>
              ))}
              <div className="col-span-2 rounded-xl border border-[hsl(152,20%,88%)] bg-[hsl(152,40%,97%)] px-3 py-3 text-sm sm:col-span-3">
                Public launch: <strong>{overview.publicLaunch ? "ON" : "OFF (Super Admin preview)"}</strong>
              </div>
            </div>
          )}

          {tab === "applications" && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1.5 text-sm"
              >
                <option value="">All</option>
                <option value="submitted">Submitted</option>
                <option value="under_review">Under review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
                <option value="draft">Draft</option>
              </select>
              {stores.length === 0 ? (
                <p className="text-sm text-muted-foreground">No applications.</p>
              ) : (
                stores.map((b) => (
                  <article key={b.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm">{b.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {b.city}, {b.country} · {b.status}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {["approve", "reject", "additional_info", "suspend"].map((decision) => (
                        <button
                          key={decision}
                          type="button"
                          disabled={!!busy}
                          onClick={() => void decide(b.id, decision)}
                          className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1 text-[11px] font-semibold capitalize disabled:opacity-50"
                        >
                          {busy === `${b.id}-${decision}` ? "…" : decision.replace("_", " ")}
                        </button>
                      ))}
                    </div>
                  </article>
                ))
              )}
            </>
          )}

          {tab === "reports" && (
            <>
              {reports.length === 0 ? (
                <p className="text-sm text-muted-foreground">No reports.</p>
              ) : (
                reports.map((r: any, i) => (
                  <article key={r.id ?? i} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3">
                    <p className="text-sm font-bold">{r.reason}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {r.status} · store {r.storeId ?? "—"} · listing {r.listingId ?? "—"}
                    </p>
                    {r.details ? <p className="mt-1 text-xs">{r.details}</p> : null}
                    <div className="mt-2 flex gap-1.5">
                      {["resolved", "dismissed", "reviewing"].map((decision) => (
                        <button
                          key={decision}
                          type="button"
                          disabled={!!busy}
                          onClick={() => void decideReport(Number(r.id), decision)}
                          className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1 text-[11px] font-semibold capitalize disabled:opacity-50"
                        >
                          {decision}
                        </button>
                      ))}
                    </div>
                  </article>
                ))
              )}
            </>
          )}

          {tab === "audit" && (
            <>
              {audit.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audit logs.</p>
              ) : (
                audit.slice(0, 50).map((row: any, i) => (
                  <div key={row.id ?? i} className="rounded-lg border border-[hsl(152,20%,92%)] bg-white px-3 py-2 text-xs">
                    <span className="font-bold">{row.action}</span>
                    {row.entityType ? ` · ${row.entityType}#${row.entityId}` : ""}
                    <span className="ml-2 text-muted-foreground">
                      {row.createdAt ? String(row.createdAt).slice(0, 19) : ""}
                    </span>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
