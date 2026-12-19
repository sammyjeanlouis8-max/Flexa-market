import CatalogCategories from "@/components/admin/CatalogCategories";
import { saveBeautyAdminCategories } from "@/lib/beautyApi";
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Scissors } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { isAdminUser, isSuperAdminUser } from "@/lib/adminCountryAccess";
import ModulePublicationReviewCounters from "@/components/admin/ModulePublicationReviewCounters";
import {
  decideBeautyBusiness,
  decideBeautyIdentity,
  decideBeautyReport,
  deleteAllBeautyAdminServices,
  deleteBeautyAdminService,
  fetchBeautyAdminAudit,
  fetchBeautyAdminBusinesses,
  fetchBeautyAdminCategories,
  fetchBeautyAdminCountries,
  fetchBeautyAdminIdentityPending,
  fetchBeautyAdminOverview,
  fetchBeautyAdminReports,
  fetchBeautyAdminServices,
  rejectAllBeautyAdminServices,
  rejectBeautyAdminService,
  saveBeautyAdminCountries,
  type BeautyAdminOverview,
  type BeautyBusiness,
  type BeautyCategory,
  type BeautyIdentityPending,
  type BeautyService,
} from "@/lib/beautyApi";

type Tab =
  | "stats"
  | "applications"
  | "models"
  | "identity"
  | "reports"
  | "audit"
  | "categories"
  | "countries";

function canModerateBeauty(user: unknown): boolean {
  const u = user as { role?: string | null; isAdmin?: boolean | null; isSuperAdmin?: boolean | null } | null;
  if (!u) return false;
  if (isSuperAdminUser(u) || isAdminUser(u)) return true;
  const role = String(u.role || "").toLowerCase();
  return role === "moderator" || role === "admin" || role === "superadmin";
}

export default function AdminBeauty() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isSa = isSuperAdminUser(user as any);
  const canManage = isSa || isAdminUser(user as any);
  const canModerate = canModerateBeauty(user);
  const [tab, setTab] = useState<Tab>("applications");
  const [overview, setOverview] = useState<BeautyAdminOverview | null>(null);
  const [businesses, setBusinesses] = useState<BeautyBusiness[]>([]);
  const [categories, setCategories] = useState<BeautyCategory[]>([]);
  const [countries, setCountries] = useState<
    Array<{ countryCode: string; enabled: boolean; status: string; notes?: string }>
  >([]);
  const [identityQueue, setIdentityQueue] = useState<BeautyIdentityPending[]>([]);
  const [models, setModels] = useState<BeautyService[]>([]);
  const [reports, setReports] = useState<unknown[]>([]);
  const [audit, setAudit] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("submitted");
  const [modelFilter, setModelFilter] = useState("under_review");

  const [unavailable, setUnavailable] = useState<string[]>([]);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const failed = new Set<string>();
    const unavailableList = (section: string) => {
      failed.add(section);
      return [];
    };
    try {
      const [ov, biz, svc] = await Promise.all([
        fetchBeautyAdminOverview(),
        fetchBeautyAdminBusinesses(statusFilter || undefined),
        fetchBeautyAdminServices(modelFilter || undefined),
      ]);
      setOverview(ov);
      setBusinesses(biz);
      setModels(svc);

      // Identity / countries / categories stay Super Admin–gated on the API.
      if (isSa) {
        const [cats, countriesRows, idv, reps, logs] = await Promise.all([
          fetchBeautyAdminCategories().catch(() => unavailableList("categories")),
          fetchBeautyAdminCountries().catch(() => unavailableList("countries")),
          fetchBeautyAdminIdentityPending().catch(() => unavailableList("identity")),
          fetchBeautyAdminReports().catch(() => unavailableList("reports")),
          fetchBeautyAdminAudit().catch(() => unavailableList("audit")),
        ]);
        setCategories(cats);
        setCountries(countriesRows);
        setIdentityQueue(idv);
        setReports(reps);
        setAudit(logs);
      } else {
        const [reps, logs] = await Promise.all([
          fetchBeautyAdminReports().catch(() => unavailableList("reports")),
          fetchBeautyAdminAudit().catch(() => unavailableList("audit")),
        ]);
        setReports(reps);
        setAudit(logs);
      }
      setUnavailable([...failed]);
    } catch (e) {
      setUnavailable(["overview"]);
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, modelFilter, isSa]);

  useEffect(() => {
    if (canModerate) void load();
  }, [canModerate, load]);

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
      await decideBeautyBusiness(id, { decision, notes });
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
      await decideBeautyReport(id, { decision });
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
      await saveBeautyAdminCountries([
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

  if (!canModerate) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <p className="text-sm text-muted-foreground">Moderator access required.</p>
      </div>
    );
  }

  async function decideIdentity(idvId: number, decision: "verified" | "rejected") {
    const rejectionReason =
      decision === "rejected"
        ? window.prompt("Rejection reason:")?.trim() || "Documents unclear"
        : undefined;
    setBusy(`idv-${idvId}-${decision}`);
    try {
      await decideBeautyIdentity(idvId, { decision, rejectionReason });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function rejectModel(id: number) {
    const reason = window.prompt("Rejection reason (required):")?.trim();
    if (!reason) return;
    setBusy(`model-reject-${id}`);
    try {
      await rejectBeautyAdminService(id, { reason });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function deleteModel(id: number) {
    if (!window.confirm(`Delete model #${id}? This soft-deletes it from public and owner lists.`)) {
      return;
    }
    const reason = window.prompt("Delete reason (optional):")?.trim() || "Deleted by admin";
    setBusy(`model-delete-${id}`);
    try {
      await deleteBeautyAdminService(id, { reason });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function rejectAllModels() {
    const reason = window.prompt("Reject pending models — reason (required):")?.trim();
    if (!reason) return;
    if (!window.confirm("Reject up to 500 pending models across all countries?")) return;
    setBusy("model-reject-all");
    try {
      const result = await rejectAllBeautyAdminServices({ reason, scope: "under_review" });
      setError(null);
      window.alert(`Rejected ${result.rejected} of ${result.attempted} models.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  async function deleteAllModels() {
    if (!window.confirm("Archive up to 500 rejected models across all countries?")) {
      return;
    }
    const reason = window.prompt("Reason for archiving rejected items (required)")?.trim();
    if (!reason) return;
    setBusy("model-delete-all");
    try {
      const result = await deleteAllBeautyAdminServices({ reason, scope: "rejected" });
      window.alert(`Deleted ${result.deleted} of ${result.attempted} models.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setBusy(null);
    }
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "applications", label: t("beauty.applications") },
    { id: "models", label: t("beauty.models", { defaultValue: "Models" }) },
    ...(isSa
      ? [{ id: "identity" as const, label: t("beauty.identityQueue", { defaultValue: "Identity" }) }]
      : []),
    { id: "stats", label: t("beauty.stats") },
    { id: "reports", label: t("beauty.reports", { defaultValue: "Reports" }) },
    { id: "audit", label: t("beauty.audit", { defaultValue: "Audit" }) },
    ...(isSa
      ? [
          { id: "categories" as const, label: t("beauty.categories") },
          { id: "countries" as const, label: t("beauty.countries") },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-4" data-testid="admin-beauty-page">
      <Link href="/admin/more" className="inline-flex items-center gap-1 text-sm font-semibold text-[hsl(350,45%,35%)]">
        <ChevronLeft className="h-4 w-4" /> {t("adminNav.more", { defaultValue: "More" })}
      </Link>
      <div className="mt-3 flex items-center gap-2">
        <Scissors className="h-6 w-6 text-[hsl(350,45%,38%)]" />
        <h1 className="text-2xl font-black tracking-tight">{t("beauty.adminTitle")}</h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t("beauty.adminSubtitle")}</p>
      <ModulePublicationReviewCounters module="beauty" />

      <div className="mt-4 flex gap-1 overflow-x-auto">
        {tabs.map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setTab(tabItem.id)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === tabItem.id
                ? "bg-[hsl(350,45%,38%)] text-white"
                : "border border-[hsl(350,20%,88%)] bg-white"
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

      {unavailable.includes(tab) || unavailable.includes("overview") ? null : loading ? (
        <p className="mt-6 text-sm text-muted-foreground">{t("beauty.loading")}</p>
      ) : (
        <div className="mt-4 space-y-3">
          {tab === "stats" && overview && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ["Businesses", overview.businesses.total],
                ["Approved", overview.businesses.approved],
                ["Submitted", overview.businesses.submitted],
                ["Suspended", overview.businesses.suspended],
                ["Appointments", overview.appointments.total],
                ["Open reports", overview.openReports],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-3">
                  <p className="text-[10px] font-semibold uppercase text-muted-foreground">{label}</p>
                  <p className="mt-1 text-xl font-black">{value}</p>
                </div>
              ))}
              <div className="col-span-2 rounded-xl border border-[hsl(350,20%,88%)] bg-[hsl(350,40%,97%)] px-3 py-3 text-sm sm:col-span-3">
                Public launch: <strong>{overview.publicLaunch ? "ON" : "OFF (Super Admin preview)"}</strong>
              </div>
            </div>
          )}

          {tab === "applications" && (
            <>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-[hsl(350,20%,88%)] px-2 py-1.5 text-sm"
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
                  <article key={b.id} className="rounded-xl border border-[hsl(350,20%,88%)] bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm">{b.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {b.businessType} · {b.city}, {b.country} · {b.status}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {canManage && [
                        ["approve", t("beauty.approve")],
                        ["reject", t("beauty.reject")],
                        ["additional_info", t("beauty.additionalInfo")],
                        ["under_review", t("beauty.underReview")],
                        ["suspend", t("beauty.suspend")],
                        ["reactivate", t("beauty.reactivate")],
                      ].map(([decision, label]) => (
                        <button
                          key={decision}
                          type="button"
                          disabled={busy === `${b.id}-${decision}`}
                          onClick={() => void decide(b.id, decision)}
                          className="rounded-lg border border-[hsl(350,20%,88%)] px-2 py-1 text-[11px] font-semibold"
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

          {tab === "models" && (
            <div className="space-y-3" data-testid="admin-beauty-models">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={modelFilter}
                  onChange={(e) => setModelFilter(e.target.value)}
                  className="rounded-lg border border-[hsl(350,20%,88%)] px-2 py-1.5 text-sm"
                >
                  <option value="">All</option>
                  <option value="under_review">Under review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
                {isSa && <><button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void rejectAllModels()}
                  className="rounded-lg border border-[hsl(0,40%,80%)] px-2.5 py-1.5 text-[11px] font-bold text-[hsl(0,50%,40%)]"
                >
                  Reject pending
                </button>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => void deleteAllModels()}
                  className="rounded-lg bg-[hsl(0,55%,42%)] px-2.5 py-1.5 text-[11px] font-bold text-white"
                >
                  Archive rejected
                </button></>}
              </div>
              {models.length === 0 ? (
                <p className="text-sm text-muted-foreground">No models.</p>
              ) : (
                models.map((m) => (
                  <article
                    key={m.id}
                    className="flex gap-3 rounded-xl border border-[hsl(350,20%,88%)] bg-white p-3"
                  >
                    {m.imageUrl ? (
                      <img
                        src={m.imageUrl}
                        alt=""
                        className="h-16 w-16 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-[hsl(350,20%,94%)] text-[10px] text-muted-foreground">
                        No photo
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{m.name}</p>
                      <p className="text-xs text-muted-foreground">
                        #{m.id} · biz {m.businessId} · {m.reviewStatus || m.status}
                        {m.subcategorySlug ? ` · ${m.subcategorySlug}` : ""}
                      </p>
                      {m.rejectionReason ? (
                        <p className="mt-1 text-[11px] text-[hsl(0,50%,40%)]">{m.rejectionReason}</p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={
                            busy === `model-reject-${m.id}` ||
                            m.reviewStatus === "rejected" ||
                            m.status === "deleted"
                          }
                          onClick={() => void rejectModel(m.id)}
                          className="rounded-lg border border-[hsl(0,40%,80%)] px-2 py-1 text-[11px] font-semibold text-[hsl(0,50%,40%)] disabled:opacity-40"
                        >
                          Reject
                        </button>
                        {canManage && <button
                          type="button"
                          disabled={busy === `model-delete-${m.id}` || m.status === "deleted"}
                          onClick={() => void deleteModel(m.id)}
                          className="rounded-lg bg-[hsl(0,55%,42%)] px-2 py-1 text-[11px] font-bold text-white disabled:opacity-40"
                        >
                          Delete
                        </button>}
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === "identity" && (
            <div className="space-y-2" data-testid="admin-beauty-identity">
              {identityQueue.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pending identity submissions.</p>
              ) : (
                identityQueue.map((row) => (
                  <article key={row.id} className="rounded-xl border border-[hsl(350,20%,88%)] bg-white p-3">
                    <p className="text-sm font-bold">
                      {row.businessName || `Business #${row.businessId}`} · {row.legalName || "—"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.documentType || "document"} · {row.status}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      {row.documentFrontUrl ? (
                        <a href={row.documentFrontUrl} target="_blank" rel="noreferrer" className="font-semibold text-[hsl(350,45%,35%)]">
                          ID front
                        </a>
                      ) : null}
                      {row.selfieUrl ? (
                        <a href={row.selfieUrl} target="_blank" rel="noreferrer" className="font-semibold text-[hsl(350,45%,35%)]">
                          Selfie
                        </a>
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busy === `idv-${row.id}-verified`}
                        onClick={() => void decideIdentity(row.id, "verified")}
                        className="rounded-lg bg-[hsl(152,45%,38%)] px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        disabled={busy === `idv-${row.id}-rejected`}
                        onClick={() => void decideIdentity(row.id, "rejected")}
                        className="rounded-lg border border-[hsl(0,40%,80%)] px-2.5 py-1 text-[11px] font-bold text-[hsl(0,50%,40%)]"
                      >
                        Reject
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}

          {tab === "reports" && (
            <div className="space-y-2">
              {reports.length === 0 ? (
                <p className="text-sm text-muted-foreground">No reports.</p>
              ) : (
                reports.map((r: any, i) => (
                  <div key={r.id ?? i} className="rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-2.5 text-sm">
                    <p className="font-bold">{r.reason || r.type || `Report #${r.id ?? i}`}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.status || "open"} · {r.entityType || "—"} #{r.entityId ?? "—"}
                    </p>
                    {r.details || r.message ? (
                      <p className="mt-1 text-xs text-muted-foreground">{r.details || r.message}</p>
                    ) : null}
                    <div className="mt-2 flex gap-1.5">
                      {["resolved", "dismissed", "reviewing"].map((decision) => (
                        <button
                          key={decision}
                          type="button"
                          disabled={!!busy}
                          onClick={() => void decideReport(Number(r.id), decision)}
                          className="rounded-lg border border-[hsl(350,20%,88%)] px-2 py-1 text-[11px] font-semibold capitalize disabled:opacity-50"
                        >
                          {decision}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "audit" && (
            <div className="space-y-2">
              {audit.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audit logs.</p>
              ) : (
                audit.slice(0, 50).map((row: any, i) => (
                  <div key={row.id ?? i} className="rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-2.5 text-xs">
                    <p className="font-bold">{row.action || row.event || "event"}</p>
                    <p className="text-muted-foreground">
                      {row.entityType || "—"} #{row.entityId ?? "—"} · {row.createdAt || row.at || ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {isSa && tab === "categories" && (
            <CatalogCategories rows={categories} save={saveBeautyAdminCategories} reload={load} />
          )}

          {tab === "countries" && (
            <div className="space-y-2">
              {countries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No country rows yet.</p>
              ) : (
                countries.map((c) => (
                  <div
                    key={c.countryCode}
                    className="flex items-center justify-between rounded-xl border border-[hsl(350,20%,88%)] bg-white px-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-bold">{c.countryCode}</p>
                      <p className="text-xs text-muted-foreground">{c.status}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy === `country-${c.countryCode}`}
                      onClick={() => void toggleCountry(c.countryCode, !c.enabled)}
                      className="rounded-lg bg-[hsl(350,40%,95%)] px-2.5 py-1.5 text-xs font-semibold text-[hsl(350,45%,35%)]"
                    >
                      {c.enabled ? "Disable" : "Enable"}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
