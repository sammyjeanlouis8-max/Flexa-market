/**
 * AdminDigitalServices — Phase 11 digital services + AI cost monitoring
 * Route: /admin/digital-services
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  Banknote,
  ChevronLeft,
  FileCheck2,
  Laptop,
  Package,
  RefreshCw,
  ScanBarcode,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { Button } from "@/components/ui/button";
import {
  fetchDigitalAdminOverview,
  type DigitalAdminOverview,
} from "@/lib/digitalServicesApi";

function fmtNum(n: number) {
  return Number(n || 0).toLocaleString();
}

function fmtUsd(n: number) {
  const v = Number(n || 0);
  return v.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

function Kpi({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: number | string;
  hint?: string;
  tone?: "neutral" | "green" | "orange" | "red" | "blue";
}) {
  const tones = {
    neutral: "border-border bg-card text-foreground",
    green:
      "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-50",
    orange:
      "border-orange-200 bg-orange-50 text-orange-950 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-50",
    red: "border-red-200 bg-red-50 text-red-950 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-50",
    blue: "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900/40 dark:bg-sky-950/30 dark:text-sky-50",
  };
  return (
    <div className={`rounded-xl border px-3 py-2.5 shadow-sm ${tones[tone]}`}>
      <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-xl font-black tabular-nums leading-none">
        {typeof value === "number" ? fmtNum(value) : value}
      </p>
      {hint ? <p className="mt-1 text-[10px] opacity-70">{hint}</p> : null}
    </div>
  );
}

function SectionCard({
  title,
  subtitle,
  icon: Icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: typeof Laptop;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card shadow-sm">
      <div className="flex items-start gap-2 border-b border-border/60 px-4 py-3">
        <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-muted">
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">{title}</h2>
          {subtitle ? <p className="text-[11px] text-muted-foreground">{subtitle}</p> : null}
        </div>
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </section>
  );
}

function StatusGrid({ rows }: { rows: Array<{ label: string; value: number }> }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {rows.map((r) => (
        <div
          key={r.label}
          className="rounded-lg border border-border/70 bg-muted/30 px-2.5 py-2"
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {r.label}
          </p>
          <p className="mt-0.5 text-lg font-black tabular-nums">{fmtNum(r.value)}</p>
        </div>
      ))}
    </div>
  );
}

export default function AdminDigitalServices() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [data, setData] = useState<DigitalAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canAccess = !!(user?.isAdmin || user?.isSuperAdmin);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchDigitalAdminOverview());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canAccess) void load();
  }, [canAccess, load]);

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <p className="text-sm text-muted-foreground">Admin access required.</p>
      </div>
    );
  }

  const byStatus = data?.orders.byStatus ?? {};

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-4 pb-10" data-testid="admin-digital-services">
      <Link
        href="/admin/more"
        className="inline-flex items-center gap-1 text-sm font-semibold text-[hsl(152,45%,35%)]"
      >
        <ChevronLeft className="h-4 w-4" /> {t("adminNav.more", { defaultValue: "More" })}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Laptop className="h-6 w-6 text-[hsl(152,45%,38%)]" />
            <h1 className="text-2xl font-black tracking-tight">
              {t("adminNav.digitalServices", { defaultValue: "Digital Services" })}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor remote freelance orders, identity review, disputes, refunds, and AI scan
            costs. Local Services live monitoring stays under Services Live.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void load()}
          disabled={loading}
          className="gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </p>
      )}

      {loading && !data ? (
        <p className="text-sm text-muted-foreground">Loading digital services overview…</p>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Kpi
              label="In progress"
              value={data.orders.inProgress}
              hint="Active digital work"
              tone="blue"
            />
            <Kpi
              label="Pending deliveries"
              value={data.orders.pendingDeliveries}
              hint="Files awaiting buyer"
              tone="orange"
            />
            <Kpi
              label="Identity pending"
              value={data.identity.pending}
              hint="Freelancer review"
              tone={data.identity.pending > 0 ? "orange" : "neutral"}
            />
            <Kpi
              label="Open disputes"
              value={data.openDisputes}
              tone={data.openDisputes > 0 ? "red" : "neutral"}
            />
            <Kpi
              label="Refunded orders"
              value={data.orders.refunded}
              tone={data.orders.refunded > 0 ? "red" : "neutral"}
            />
            <Kpi
              label="Published listings"
              value={data.listings.published}
              hint={`${fmtNum(data.listings.total)} total`}
              tone="green"
            />
          </div>

          <div className="rounded-xl border border-[hsl(152,20%,88%)] bg-[hsl(152,40%,97%)] px-3 py-3 text-sm">
            Checkout:{" "}
            <strong>{data.checkoutEnabled ? "ON" : "OFF (compliance gate)"}</strong>
            {" · "}
            Public launch: <strong>{data.publicLaunch ? "ON" : "OFF"}</strong>
            {" · "}
            Shipping address: <strong>never required</strong>
            {data.generatedAt ? (
              <span className="ml-2 text-xs text-muted-foreground">
                Updated {new Date(data.generatedAt).toLocaleString()}
              </span>
            ) : null}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard
              title="Orders by status"
              subtitle="Full digital order lifecycle"
              icon={ShoppingBag}
            >
              <StatusGrid
                rows={[
                  { label: "Awaiting payment", value: byStatus.awaiting_payment ?? 0 },
                  { label: "Awaiting requirements", value: byStatus.awaiting_requirements ?? 0 },
                  { label: "Confirmed", value: byStatus.confirmed ?? 0 },
                  { label: "In progress", value: byStatus.in_progress ?? 0 },
                  { label: "Delivered (pending)", value: byStatus.delivered ?? 0 },
                  { label: "Revision requested", value: byStatus.revision_requested ?? 0 },
                  { label: "Completed", value: byStatus.completed ?? 0 },
                  { label: "Cancelled", value: byStatus.cancelled ?? 0 },
                  { label: "Disputed", value: byStatus.disputed ?? 0 },
                  { label: "Refunded", value: byStatus.refunded ?? 0 },
                ]}
              />
            </SectionCard>

            <SectionCard
              title="Listings & freelancers"
              subtitle="Catalog and seller health"
              icon={Package}
            >
              <StatusGrid
                rows={[
                  { label: "Listings total", value: data.listings.total },
                  { label: "Published", value: data.listings.published },
                  { label: "Draft", value: data.listings.draft },
                  { label: "Paused", value: data.listings.paused },
                  { label: "Rejected", value: data.listings.rejected },
                  { label: "Freelancers", value: data.freelancers.total },
                  { label: "Active freelancers", value: data.freelancers.active },
                  { label: "Suspended freelancers", value: data.freelancers.suspended ?? 0 },
                ]}
              />
            </SectionCard>

            <SectionCard
              title="Identity verification"
              subtitle="Freelancer identity_status"
              icon={ShieldCheck}
            >
              <StatusGrid
                rows={[
                  { label: "Pending review", value: data.identity.pendingReview },
                  { label: "Verified", value: data.identity.verified },
                  { label: "Unverified", value: data.identity.unverified },
                  { label: "Rejected", value: data.identity.rejected },
                  { label: "Suspended", value: data.identity.suspended },
                ]}
              />
            </SectionCard>

            <SectionCard
              title="Disputes & refunds"
              subtitle="Open cases and refund outcomes"
              icon={AlertTriangle}
            >
              <StatusGrid
                rows={[
                  { label: "Open disputes", value: data.disputes.open },
                  { label: "Under review", value: data.disputes.underReview },
                  { label: "Resolved (buyer)", value: data.disputes.resolvedBuyer },
                  { label: "Resolved (seller)", value: data.disputes.resolvedSeller },
                  { label: "Dispute refunded", value: data.disputes.refunded },
                  { label: "Dismissed", value: data.disputes.dismissed },
                  { label: "Orders refunded", value: data.refunds.ordersRefunded },
                  { label: "Dispute refunds", value: data.refunds.disputesRefunded },
                ]}
              />
            </SectionCard>

            <SectionCard
              title="Commissions"
              subtitle="Placeholder until payouts land"
              icon={Banknote}
            >
              <div className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-4 text-sm">
                <p className="font-semibold capitalize text-foreground">
                  {data.commissions.status}
                </p>
                <p className="mt-1 text-muted-foreground">{data.commissions.note}</p>
                <p className="mt-3 text-xs text-muted-foreground">
                  Earned: {fmtNum(data.commissions.earnedMinor / 100)} {data.commissions.currency}
                  {" · "}
                  Rate: {data.commissions.rateBps == null ? "—" : `${data.commissions.rateBps} bps`}
                </p>
              </div>
            </SectionCard>

            <SectionCard
              title="AI usage & costs"
              subtitle="From ai_scan_events (image bytes never stored)"
              icon={ScanBarcode}
            >
              {!data.aiUsage.tablesReady ? (
                <p className="text-sm text-muted-foreground">
                  AI scan events table is not ready yet.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Kpi label="Scan events" value={data.aiUsage.totalEvents} />
                    <Kpi
                      label="Success"
                      value={data.aiUsage.successEvents}
                      hint={`${fmtNum(data.aiUsage.uniqueContentHashes)} unique hashes`}
                      tone="green"
                    />
                    <Kpi
                      label="Approx tokens"
                      value={data.aiUsage.approxTokens}
                      hint="Sum of approx_tokens"
                    />
                    <Kpi
                      label="Est. cost"
                      value={fmtUsd(data.aiUsage.estimatedCostUsd)}
                      hint="Blended Haiku estimate"
                      tone="blue"
                    />
                  </div>
                  {data.aiUsage.byMode.length > 0 ? (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[320px] text-left text-sm">
                        <thead>
                          <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                            <th className="px-2 py-2 font-semibold">Mode</th>
                            <th className="px-2 py-2 text-right font-semibold">Count</th>
                            <th className="px-2 py-2 text-right font-semibold">OK</th>
                            <th className="px-2 py-2 text-right font-semibold">Tokens</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.aiUsage.byMode.map((r) => (
                            <tr key={r.mode} className="border-b border-border/40 last:border-0">
                              <td className="px-2 py-2 font-medium">{r.mode}</td>
                              <td className="px-2 py-2 text-right tabular-nums">
                                {fmtNum(r.count)}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums">
                                {fmtNum(r.successCount)}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums">
                                {fmtNum(r.approxTokens)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="mt-3 text-center text-sm text-muted-foreground">
                      No AI scan events recorded yet.
                    </p>
                  )}
                  {data.aiUsage.processLocal ? (
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      Process-local (this API instance):{" "}
                      {fmtNum(data.aiUsage.processLocal.calls)} calls ·{" "}
                      {fmtNum(data.aiUsage.processLocal.approxTokens)} tokens · cache{" "}
                      {fmtNum(data.aiUsage.processLocal.cacheSize)}
                    </p>
                  ) : null}
                  <p className="mt-2 text-[11px]">
                    <Link
                      href="/admin/search-intelligence"
                      className="font-semibold text-[hsl(152,45%,35%)] underline-offset-2 hover:underline"
                    >
                      Open Search Intelligence
                    </Link>{" "}
                    for demand and conversion detail.
                  </p>
                </>
              )}
            </SectionCard>
          </div>

          <SectionCard
            title="Pending digital deliveries"
            subtitle="Orders in delivered status — file packages awaiting buyer accept or revision"
            icon={FileCheck2}
          >
            <p className="text-sm text-muted-foreground">
              {data.orders.pendingDeliveries === 0
                ? "No digital deliveries waiting on buyers."
                : `${fmtNum(data.orders.pendingDeliveries)} order(s) currently waiting for buyer acceptance of delivered files.`}
            </p>
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
