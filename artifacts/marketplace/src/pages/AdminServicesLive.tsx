import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  ChevronLeft,
  Clock,
  MapPin,
  Phone,
  RefreshCw,
  Shield,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  fetchServicesLiveBookingDetail,
  fetchServicesLiveMonitoring,
  formatElapsed,
  patchServicesSafetyAlert,
  servicesLiveStatusLabel,
  type ServicesLiveBooking,
  type ServicesLiveMonitoringSummary,
} from "@/lib/servicesSafetyApi";

const STATUS_FILTERS = [
  "all",
  "requested",
  "confirmed",
  "on_the_way",
  "arrived",
  "in_progress",
  "completed",
  "cancelled",
  "disputed",
  "overdue",
] as const;

function canAccessLive(user: { isAdmin?: boolean; isSuperAdmin?: boolean; role?: string } | null | undefined) {
  if (!user) return false;
  const role = user.role ?? (user.isSuperAdmin ? "superadmin" : user.isAdmin ? "admin" : "user");
  return !!(
    user.isAdmin
    || user.isSuperAdmin
    || role === "admin"
    || role === "superadmin"
    || role === "moderator"
  );
}

function Kpi({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number | string;
  tone?: "neutral" | "green" | "orange" | "red" | "blue";
}) {
  const tones = {
    neutral: "border-border bg-card text-foreground",
    green: "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-50",
    orange: "border-orange-200 bg-orange-50 text-orange-950 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-50",
    red: "border-red-200 bg-red-50 text-red-950 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-50",
    blue: "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900/40 dark:bg-sky-950/30 dark:text-sky-50",
  };
  return (
    <div className={cn("rounded-xl border px-3 py-2.5 shadow-sm", tones[tone])}>
      <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-xl font-black tabular-nums leading-none">{value}</p>
    </div>
  );
}

function VerifiedBadges({ row }: { row: ServicesLiveBooking }) {
  return (
    <div className="flex flex-wrap gap-1">
      {(row.customerVerified || row.kycVerified) && (
        <Badge variant="outline" className="gap-1 text-[10px]">
          <BadgeCheck className="h-3 w-3 text-sky-500" /> Customer
        </Badge>
      )}
      {row.professionalVerified && (
        <Badge variant="outline" className="gap-1 text-[10px]">
          <BadgeCheck className="h-3 w-3 text-emerald-500" /> Pro
        </Badge>
      )}
      {row.phoneVerified && (
        <Badge variant="outline" className="gap-1 text-[10px]">
          <Phone className="h-3 w-3" /> Phone
        </Badge>
      )}
      {row.startPinVerified && (
        <Badge className="bg-emerald-600 text-[10px] text-white hover:bg-emerald-600">Start PIN</Badge>
      )}
      {row.endPinVerified && (
        <Badge className="bg-slate-700 text-[10px] text-white hover:bg-slate-700">End PIN</Badge>
      )}
    </div>
  );
}

function summaryValue(summary: ServicesLiveMonitoringSummary | undefined, key: keyof ServicesLiveMonitoringSummary) {
  const n = summary?.[key];
  return n == null || !Number.isFinite(Number(n)) ? 0 : Number(n);
}

export default function AdminServicesLive() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("all");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const allowed = canAccessLive(user as any);

  const liveQ = useQuery({
    queryKey: ["services-live-monitoring", statusFilter, q],
    queryFn: () =>
      fetchServicesLiveMonitoring({
        status: statusFilter === "all" ? undefined : statusFilter,
        q: q.trim() || undefined,
      }),
    enabled: allowed,
    refetchInterval: 5000,
    staleTime: 4000,
    retry: 1,
  });

  const detailQ = useQuery({
    queryKey: ["services-live-booking", selectedId],
    queryFn: () => fetchServicesLiveBookingDetail(selectedId!),
    enabled: allowed && selectedId != null,
    refetchInterval: selectedId != null ? 5000 : false,
    retry: 1,
  });

  const summary = liveQ.data?.summary;
  const bookings = liveQ.data?.bookings ?? [];
  const selected = detailQ.data?.booking ?? bookings.find((b) => b.id === selectedId) ?? null;

  const filtered = useMemo(() => {
    if (statusFilter === "overdue") return bookings.filter((b) => b.overdue);
    if (statusFilter === "all") return bookings;
    return bookings.filter((b) => b.status === statusFilter);
  }, [bookings, statusFilter]);

  async function onAlertAction(alertId: number, action: "acknowledge" | "escalate") {
    setActionBusy(`${alertId}-${action}`);
    setActionError(null);
    try {
      await patchServicesSafetyAlert(alertId, { action });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["services-live-monitoring"] }),
        selectedId != null
          ? qc.invalidateQueries({ queryKey: ["services-live-booking", selectedId] })
          : Promise.resolve(),
      ]);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setActionBusy(null);
    }
  }

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <p className="text-sm text-muted-foreground">
          {t("services.liveAccessDenied", { defaultValue: "Moderator or admin access required." })}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-4" data-testid="admin-services-live">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1 text-sm font-semibold text-[hsl(152,45%,35%)]"
        >
          <ChevronLeft className="h-4 w-4" />
          {t("adminNav.dashboard", { defaultValue: "Dashboard" })}
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500 text-white">
            <Shield className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-black tracking-tight sm:text-2xl">
              {t("services.liveMonitoringTitle", { defaultValue: "Live Service Monitoring" })}
            </h1>
            <p className="text-xs text-muted-foreground">
              {t("services.liveMonitoringSubtitle", {
                defaultValue: "Active bookings, verification, and safety alerts",
              })}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void liveQ.refetch()}
          disabled={liveQ.isFetching}
        >
          <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", liveQ.isFetching && "animate-spin")} />
          Refresh
        </Button>
        <Badge variant="outline" className="gap-1 text-[10px] font-bold uppercase">
          <Activity className="h-3 w-3 text-orange-500" />
          Live · 5s
        </Badge>
      </div>

      <p className="mt-3 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-950 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-50">
        {t("services.liveMonitoringDisclaimer", {
          defaultValue:
            "Automated monitoring runs continuously. Human emergency support availability depends on staffing — always call local emergency services when needed.",
        })}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Active" value={summaryValue(summary, "active")} tone="green" />
        <Kpi label="Pending / Requested" value={summaryValue(summary, "pending") || summaryValue(summary, "requested")} tone="blue" />
        <Kpi label="Confirmed" value={summaryValue(summary, "confirmed")} />
        <Kpi label="On the way" value={summaryValue(summary, "onTheWay")} tone="orange" />
        <Kpi label="Arrived" value={summaryValue(summary, "arrived")} tone="orange" />
        <Kpi label="In progress" value={summaryValue(summary, "inProgress")} tone="green" />
        <Kpi label="Overdue" value={summaryValue(summary, "overdue")} tone="red" />
        <Kpi label="Completed" value={summaryValue(summary, "completed")} />
        <Kpi label="Cancelled" value={summaryValue(summary, "cancelled")} />
        <Kpi label="Disputed" value={summaryValue(summary, "disputed")} tone="red" />
        <Kpi label="Safety alerts" value={summaryValue(summary, "safetyAlerts")} tone="red" />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("services.liveSearchPlaceholder", {
            defaultValue: "Search ref, customer, pro…",
          })}
          className="h-9 min-w-[12rem] flex-1 rounded-lg border border-border bg-card px-3 text-sm outline-none focus:border-[hsl(152,45%,40%)]"
        />
        <div className="flex max-w-full gap-1 overflow-x-auto pb-1">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold capitalize",
                statusFilter === s
                  ? "bg-orange-500 text-white"
                  : "border border-border bg-card text-muted-foreground hover:bg-muted/50",
              )}
            >
              {s === "all" ? "All" : servicesLiveStatusLabel(s)}
            </button>
          ))}
        </div>
      </div>

      {liveQ.isError && (
        <p className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {(liveQ.error as Error)?.message
            || t("services.liveApiUnavailable", {
              defaultValue: "Live monitoring API is not available yet. Data will appear when the endpoint is live.",
            })}
        </p>
      )}

      <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-border bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 font-bold">Ref</th>
              <th className="px-3 py-2.5 font-bold">Category</th>
              <th className="px-3 py-2.5 font-bold">Customer / Pro</th>
              <th className="px-3 py-2.5 font-bold">Verification</th>
              <th className="px-3 py-2.5 font-bold">Schedule</th>
              <th className="px-3 py-2.5 font-bold">Location</th>
              <th className="px-3 py-2.5 font-bold">Status</th>
              <th className="px-3 py-2.5 font-bold">Elapsed</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">
                  {liveQ.isLoading
                    ? t("services.loading", { defaultValue: "Loading…" })
                    : t("services.liveEmpty", { defaultValue: "No bookings in this view." })}
                </td>
              </tr>
            ) : (
              filtered.map((row) => {
                const ref = row.ref || row.bookingRef || `#${row.id}`;
                const when = row.startsAt || row.scheduledAt;
                return (
                  <tr
                    key={row.id}
                    className={cn(
                      "cursor-pointer border-b border-border/70 hover:bg-muted/30",
                      selectedId === row.id && "bg-orange-50/70 dark:bg-orange-950/20",
                      row.overdue && "bg-red-50/40 dark:bg-red-950/10",
                    )}
                    onClick={() => setSelectedId(row.id)}
                  >
                    <td className="px-3 py-2.5 font-semibold tabular-nums">{ref}</td>
                    <td className="px-3 py-2.5 capitalize">{row.category || row.categorySlug || "—"}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{row.customerName || "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.professionalName || row.businessName || "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5"><VerifiedBadges row={row} /></td>
                    <td className="px-3 py-2.5 text-xs">
                      {when ? new Date(when).toLocaleString() : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {row.locationAuthorized ? (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-orange-500" />
                          {row.locationLabel || row.city || row.country || "Authorized"}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Not shared</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge
                        className={cn(
                          "capitalize",
                          row.overdue
                            ? "bg-red-600 text-white hover:bg-red-600"
                            : row.status === "in_progress"
                              ? "bg-emerald-600 text-white hover:bg-emerald-600"
                              : "bg-slate-700 text-white hover:bg-slate-700",
                        )}
                      >
                        {servicesLiveStatusLabel(row.status)}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">
                      <span className="inline-flex items-center gap-1 text-xs">
                        <Clock className="h-3 w-3" />
                        {formatElapsed(row.elapsedMinutes)}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selectedId != null && (
        <div
          className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-border bg-background shadow-2xl"
          data-testid="services-live-detail-drawer"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <h2 className="text-base font-black">
                {selected?.ref || selected?.bookingRef || `#${selectedId}`}
              </h2>
              <p className="text-xs capitalize text-muted-foreground">
                {selected ? servicesLiveStatusLabel(selected.status) : "…"}
              </p>
            </div>
            <button
              type="button"
              className="rounded-full p-2 hover:bg-muted"
              onClick={() => setSelectedId(null)}
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {detailQ.isError && (
              <p className="text-xs text-destructive">
                {(detailQ.error as Error)?.message || "Detail unavailable"}
              </p>
            )}

            {selected && (
              <>
                <section className="space-y-1 text-sm">
                  <p><span className="text-muted-foreground">Customer:</span> {selected.customerName || "—"}</p>
                  <p><span className="text-muted-foreground">Pro:</span> {selected.professionalName || selected.businessName || "—"}</p>
                  <p><span className="text-muted-foreground">Category:</span> {selected.category || selected.categorySlug || "—"}</p>
                  <VerifiedBadges row={selected} />
                </section>

                <section>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">History</h3>
                  <ul className="space-y-1.5">
                    {(selected.history ?? []).length === 0 ? (
                      <li className="text-xs text-muted-foreground">No history yet.</li>
                    ) : (
                      (selected.history ?? []).map((h, i) => (
                        <li key={`${h.at}-${i}`} className="rounded-lg border border-border px-2.5 py-1.5 text-xs">
                          <span className="font-semibold capitalize">{servicesLiveStatusLabel(h.status)}</span>
                          <span className="ml-2 text-muted-foreground">{new Date(h.at).toLocaleString()}</span>
                          {h.note && <p className="mt-0.5 text-muted-foreground">{h.note}</p>}
                        </li>
                      ))
                    )}
                  </ul>
                </section>

                <section>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">Incidents</h3>
                  <ul className="space-y-1.5">
                    {(selected.incidents ?? []).length === 0 ? (
                      <li className="text-xs text-muted-foreground">No incidents.</li>
                    ) : (
                      (selected.incidents ?? []).map((inc) => (
                        <li key={inc.id} className="rounded-lg border border-red-200 bg-red-50/60 px-2.5 py-1.5 text-xs dark:border-red-900/40 dark:bg-red-950/20">
                          <div className="font-semibold">{inc.type || "Incident"} · {inc.severity || "—"}</div>
                          <p className="text-muted-foreground">{inc.description}</p>
                        </li>
                      ))
                    )}
                  </ul>
                </section>

                <section>
                  <h3 className="mb-2 flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    <AlertTriangle className="h-3.5 w-3.5 text-orange-500" /> Safety alerts
                  </h3>
                  {actionError && <p className="mb-2 text-xs text-destructive">{actionError}</p>}
                  <ul className="space-y-2">
                    {(selected.alerts ?? []).length === 0 ? (
                      <li className="text-xs text-muted-foreground">No open alerts.</li>
                    ) : (
                      (selected.alerts ?? []).map((alert) => (
                        <li key={alert.id} className="rounded-xl border border-orange-200 bg-orange-50/70 p-2.5 text-xs dark:border-orange-900/40 dark:bg-orange-950/20">
                          <div className="font-bold">{alert.title || `Alert #${alert.id}`}</div>
                          <p className="mt-0.5 text-muted-foreground">{alert.message || alert.body}</p>
                          <p className="mt-1 capitalize text-muted-foreground">
                            {alert.status || "open"} · {alert.severity || "—"}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={
                                actionBusy != null
                                || !!alert.acknowledgedAt
                                || ["acknowledged", "escalated", "resolved"].includes(String(alert.status || ""))
                              }
                              onClick={() => void onAlertAction(alert.id, "acknowledge")}
                            >
                              Acknowledge
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="bg-orange-600 text-white hover:bg-orange-700"
                              disabled={
                                actionBusy != null
                                || !!alert.escalatedAt
                                || ["escalated", "resolved"].includes(String(alert.status || ""))
                              }
                              onClick={() => void onAlertAction(alert.id, "escalate")}
                            >
                              Escalate
                            </Button>
                          </div>
                        </li>
                      ))
                    )}
                  </ul>
                </section>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
