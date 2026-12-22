import { ServiceModeration } from "@/components/services/ServiceModeration";
import CatalogCategories from "@/components/admin/CatalogCategories";
import { saveServicesAdminCategories } from "@/lib/servicesApi";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Wrench } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { isAdminUser, isSuperAdminUser } from "@/lib/adminCountryAccess";
import ModulePublicationReviewCounters from "@/components/admin/ModulePublicationReviewCounters";
import AdminModuleModelsPanel from "@/components/admin/AdminModuleModelsPanel";
import {
  decideServicesBusiness,
  decideServicesReport,
  fetchServicesAdminBusinesses,
  fetchServicesAdminCategories,
  fetchServicesAdminCountries,
  fetchServicesAdminOverview,
  fetchServicesAdminReports,
  saveServicesAdminCountries,
  type ServicesAdminOverview,
  type ServicesBusiness,
  type ServicesCategory,
} from "@/lib/servicesApi";

type Tab = "stats" | "applications" | "models" | "categories" | "countries" | "reports";

export default function AdminServices() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSa = isSuperAdminUser(user as any);
  const canAdmin = isAdminUser(user as any);
  const [tab, setTab] = useState<Tab>("models");
  const [overview, setOverview] = useState<ServicesAdminOverview | null>(null);
  const [businesses, setBusinesses] = useState<ServicesBusiness[]>([]);
  const [categories, setCategories] = useState<ServicesCategory[]>([]);
  const [countries, setCountries] = useState<
    Array<{ countryCode: string; enabled: boolean; status: string; notes?: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("submitted");
  const [reports, setReports] = useState<unknown[]>([]);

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
      const [ov, biz, cats, countriesRows, reportsRows] = await Promise.all([
        fetchServicesAdminOverview(),
        fetchServicesAdminBusinesses(statusFilter || undefined),
        fetchServicesAdminCategories(),
        fetchServicesAdminCountries(),
        fetchServicesAdminReports().catch(() => unavailableList("reports")),
      ]);
      setOverview(ov);
      setBusinesses(biz);
      setCategories(cats);
      setCountries(countriesRows);
      setReports(reportsRows);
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
      await decideServicesBusiness(id, { decision, notes });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function decideReport(id: number, decision: string) {
    if (!Number.isFinite(id) || id <= 0) return;
    setBusy(`report-${id}-${decision}`);
    try {
      await decideServicesReport(id, { decision });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function toggleCountry(code: string, enabled: boolean) {
    setBusy(`country-${code}`);
    try {
      await saveServicesAdminCountries([
        {
          countryCode: code,
          enabled,
          status: enabled ? "approved" : "under_review",
        },
      ]);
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
    { id: "models", label: t("services.models", { defaultValue: "Models" }) },
    ...(isSa
      ? [
          { id: "applications" as const, label: t("services.applications") },
          { id: "stats" as const, label: t("services.stats") },
          { id: "categories" as const, label: t("services.categories") },
          { id: "countries" as const, label: t("services.countries") },
          { id: "reports" as const, label: t("services.reports", { defaultValue: "Reports" }) },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-4" data-testid="admin-beauty-page">
      <Link href="/admin/more" className="inline-flex items-center gap-1 text-sm font-semibold text-[hsl(152,45%,35%)]">
        <ChevronLeft className="h-4 w-4" /> {t("adminNav.more", { defaultValue: "More" })}
      </Link>
      <div className="mt-3 flex items-center gap-2">
        <Wrench className="h-6 w-6 text-[hsl(152,45%,38%)]" />
        <h1 className="text-2xl font-black tracking-tight">{t("services.adminTitle")}</h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("services.adminSubtitle")}</p>
      <ModulePublicationReviewCounters module="services" />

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
      {error && (
        <p className="mt-3 text-sm font-semibold text-[hsl(0,55%,40%)]">{error}</p>
      )}

      {tab === "models" ? (
        <div className="mt-4">
          <ServiceModeration canEdit={isSa}/>
          <AdminModuleModelsPanel module="services" itemLabel="offerings" />
        </div>
      ) : unavailable.includes(tab) || unavailable.includes("overview") ? null : loading ? (
        <p className="mt-6 text-sm text-muted-foreground">{t("services.loading")}</p>
      ) : (
        <div className="mt-4 space-y-3">
          {tab === "stats" && overview && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ["Businesses", overview.businesses.total],
                ["Approved", overview.businesses.approved],
                ["Submitted", overview.businesses.submitted],
                ["Suspended", overview.businesses.suspended],
                ["Bookings", overview.bookings.total],
                ["Open reports", overview.openReports],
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
                <option value="additional_info_required">Additional info</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
                <option value="draft">Draft</option>
              </select>
              {businesses.length === 0 ? (
                <p className="text-sm text-muted-foreground">No applications.</p>
              ) : (
                businesses.map((b) => (
                  <article key={b.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm">{b.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {b.businessType} · {b.city}, {b.country} · {b.status}
                        </p>
                        {(b as any).formSchemaVersion ? (
                          <p className="mt-1 text-[10px] text-muted-foreground">
                            Form schema v{(b as any).formSchemaVersion}
                          </p>
                        ) : null}
                        {(b as any).categoryAttributes &&
                        Object.keys((b as any).categoryAttributes as object).length > 0 ? (
                          <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-[hsl(152,30%,97%)] p-2 text-[10px] leading-relaxed">
                            {JSON.stringify((b as any).categoryAttributes, null, 2)}
                          </pre>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[
                        ["approve", t("services.approve")],
                        ["reject", t("services.reject")],
                        ["additional_info", t("services.additionalInfo")],
                        ["under_review", t("services.underReview")],
                        ["suspend", t("services.suspend")],
                        ["reactivate", t("services.reactivate")],
                      ].map(([decision, label]) => (
                        <button
                          key={decision}
                          type="button"
                          disabled={busy === `${b.id}-${decision}`}
                          onClick={() => void decide(b.id, decision)}
                          className="rounded-lg border border-[hsl(152,20%,88%)] px-2 py-1 text-[11px] font-semibold"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </article>
                ))
              )}
            </>
          )}

          {isSa && tab === "categories" && (
            <CatalogCategories rows={categories} save={saveServicesAdminCategories} reload={load} />
          )}

          {tab === "countries" && (
            <div className="space-y-2">
              {countries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No country rows yet.</p>
              ) : (
                countries.map((c) => (
                  <div
                    key={c.countryCode}
                    className="flex items-center justify-between rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-bold">{c.countryCode}</p>
                      <p className="text-xs text-muted-foreground">{c.status}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy === `country-${c.countryCode}`}
                      onClick={() => void toggleCountry(c.countryCode, !c.enabled)}
                      className="rounded-lg bg-[hsl(152,40%,95%)] px-2.5 py-1.5 text-xs font-semibold text-[hsl(152,45%,35%)]"
                    >
                      {c.enabled ? "Disable" : "Enable"}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "reports" && (
            <div className="space-y-2" data-testid="admin-services-reports">
              {reports.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("services.noReports", { defaultValue: "No open service reports." })}
                </p>
              ) : (
                reports.map((raw, idx) => {
                  const r = raw as Record<string, unknown>;
                  const id = String(r.id ?? idx);
                  return (
                    <article
                      key={id}
                      className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm"
                    >
                      <p className="font-bold">
                        #{id} · {String(r.status ?? "open")} · {String(r.reason || r.type || "report")}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {String(r.details || r.body || r.notes || "").slice(0, 240) || "—"}
                      </p>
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
                  );
                })
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
