import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowUpRight,
  Banknote,
  BellRing,
  Car,
  ChevronRight,
  CreditCard,
  Film,
  Headphones,
  Package,
  RotateCcw,
  Send,
  Shield,
  ShoppingBag,
  Truck,
  Users,
  UserCheck,
  UserX,
  Wifi,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { useAdminCountry } from "@/contexts/admin-country";
import { COUNTRY_FLAGS } from "@/lib/countries";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { MobileSelect } from "@/components/ui/mobile-select";

type UserCountryRow = { country: string; count: number; percent: number };

type AdminStatsPayload = {
  globalTotalRegisteredUsers?: number;
  totalUsers?: number;
  onlineUsers?: number;
  activeUsers?: number;
  newRegistrations?: number;
  newRegistrationsToday?: number;
  newRegistrationsThisWeek?: number;
  newRegistrationsThisMonth?: number;
  registeredBuyers?: number;
  registeredSellers?: number;
  verifiedUsers?: number;
  verifiedSellers?: number;
  suspendedAccounts?: number;
  bannedUsers?: number;
  usersByCountry?: UserCountryRow[];
  countryFilter?: string | null;
  filteredActive?: boolean;
  totalOrders?: number;
  netPlatformRevenue?: number;
  promotionalRevenue?: number;
  gmv?: number;
  visitsToday?: number | null;
  metricDefinitions?: Record<string, string>;
};

type TrafficResponse = {
  trafficRestricted?: boolean;
  summary: {
    visitsToday: number;
    visitsYesterday: number;
    visitsThisWeek: number;
    visitsLastWeek: number;
    visitsThisMonth: number;
    visitsLastMonth: number;
    visitsAllTime: number;
    onlineUsers: number;
    activeSessions?: number;
    activeNow?: number;
    rangeUniqueVisitors?: number;
    rangeSessions?: number;
    rangePageViews?: number;
    rangeProductViews?: number;
    guestVisitors?: number;
    registeredVisitors?: number;
  };
  series: { date: string; visits: number; sessions?: number; pageViews?: number }[];
  countries?: { country: string; visitors: number }[];
  devices?: { device: string; visitors: number }[];
  sources?: { source: string; visitors: number }[];
  note?: string;
};

type PlatformRevenue = {
  summary?: {
    totalRevenue?: number;
    orderCount?: number;
    gmv?: number;
  };
};

type PeriodKey = "today" | "7d" | "30d" | "year";

async function adminGet<T>(path: string): Promise<T | null> {
  const token = localStorage.getItem("flexamarket_token");
  const res = await fetch(path, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401 || res.status === 403) return null;
  if (!res.ok) return null;
  return res.json() as Promise<T>;
}

function fmtInt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return Number(n).toLocaleString();
}

function fmtMoney(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  return `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

function pctDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? 100 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function KpiTile({
  label,
  value,
  delta,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  delta?: number | null;
  tone: "green" | "blue" | "orange" | "purple";
  icon: typeof Users;
}) {
  const tones = {
    green: "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-50",
    blue: "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-50",
    orange: "border-orange-200 bg-orange-50 text-orange-950 dark:border-orange-900/50 dark:bg-orange-950/30 dark:text-orange-50",
    purple: "border-violet-200 bg-violet-50 text-violet-950 dark:border-violet-900/50 dark:bg-violet-950/30 dark:text-violet-50",
  };
  const iconTone = {
    green: "bg-emerald-600 text-white",
    blue: "bg-sky-600 text-white",
    orange: "bg-orange-500 text-white",
    purple: "bg-violet-600 text-white",
  };
  return (
    <div className={cn("rounded-2xl border p-3 shadow-sm", tones[tone])} data-testid={`admin-kpi-${label}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide opacity-70">{label}</p>
          <p className="mt-1 text-2xl font-black tabular-nums leading-none">{value}</p>
          {delta != null && (
            <p className="mt-1.5 inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <ArrowUpRight className="h-3 w-3" />
              {delta >= 0 ? "+" : ""}{delta}%
            </p>
          )}
        </div>
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-xl", iconTone[tone])}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
    </div>
  );
}

function ModuleCard({
  href,
  title,
  desc,
  icon: Icon,
  color,
}: {
  href: string;
  title: string;
  desc: string;
  icon: typeof Users;
  color: string;
}) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 shadow-sm transition-colors hover:border-[hsl(152,65%,18%)]/40 hover:bg-muted/40"
      data-testid={`admin-module-${href.replace(/\W+/g, "-")}`}
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white", color)}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-foreground">{title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{desc}</span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/**
 * Flexa Control — Super Admin Command Center (2026 enterprise redesign).
 * Real visitor analytics (guests + registered); never fabricates missing dimensions.
 */
export default function AdminControlCenterDashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const {
    selectedCountry,
    setSelectedCountry,
    canSelectAll,
    pickerCountries,
    isSuperAdmin: countryIsSA,
    effectiveCountry,
  } = useAdminCountry();
  const role = user?.role ?? (user?.isSuperAdmin ? "superadmin" : user?.isAdmin ? "admin" : "user");
  const isSuperAdmin = role !== "moderator" && role !== "support" && !!(user?.isSuperAdmin || role === "superadmin" || countryIsSA);
  const isModerator = role === "moderator";
  const [period, setPeriod] = useState<PeriodKey>("today");

  const periodDays = period === "today" ? 1 : period === "7d" ? 7 : period === "30d" ? 30 : 365;
  const statsCountry = selectedCountry && selectedCountry !== "all" ? selectedCountry : null;

  const statsQ = useQuery({
    queryKey: ["admin-control-stats", user?.id, statsCountry],
    queryFn: () => adminGet<AdminStatsPayload>(
      statsCountry ? `/api/admin/stats?country=${encodeURIComponent(statsCountry)}` : "/api/admin/stats",
    ),
    staleTime: 60_000,
    refetchInterval: 120_000,
    enabled: !isModerator,
  });
  const s = statsQ.data ?? undefined;

  // Online presence only — 30s poll without reloading full dashboard aggregates.
  const onlineQ = useQuery({
    queryKey: ["admin-control-online", user?.id, statsCountry],
    queryFn: () => adminGet<{ onlineUsers: number | null }>(statsCountry ? "/api/admin/stats/online?country=" + encodeURIComponent(statsCountry) : "/api/admin/stats/online"),
    staleTime: 15_000,
    refetchInterval: 30_000,
    enabled: !isModerator,
  });
  const onlineUsersLive = onlineQ.data?.onlineUsers ?? s?.onlineUsers;

  const trafficQ = useQuery({
    queryKey: ["admin-control-traffic", user?.id, statsCountry, period],
    queryFn: () => adminGet<TrafficResponse>(`/api/admin/analytics/traffic?period=${period}&days=${periodDays}${statsCountry ? "&country=" + encodeURIComponent(statsCountry) : ""}`),
    staleTime: 30_000,
    refetchInterval: 60_000,
    enabled: !isModerator,
  });

  const revenueQ = useQuery({
    queryKey: ["admin-control-revenue", period],
    queryFn: () => adminGet<PlatformRevenue>(
      `/api/admin/platform-revenue?period=${period}`,
    ),
    staleTime: 60_000,
    enabled: isSuperAdmin,
  });

  const traffic = trafficQ.data?.summary;
  const visitors = traffic?.rangeUniqueVisitors ?? 0;
  const visitorsPrev = traffic?.visitsYesterday ?? 0;

  const guests = traffic?.guestVisitors ?? 0;
  const registered = traffic?.registeredVisitors ?? 0;
  const guestRegTotal = Math.max(guests + registered, 1);
  const guestPct = Math.round((guests / guestRegTotal) * 100);
  const regPct = Math.max(0, 100 - guestPct);

  const chartData = useMemo(() => {
    const series = trafficQ.data?.series ?? [];
    return series.map((row) => ({
      ...row,
      label: period === "today"
        ? row.date.slice(5)
        : row.date.slice(5),
    }));
  }, [trafficQ.data?.series, period]);

  const countries = trafficQ.data?.countries ?? [];
  const countryTotal = Math.max(countries.reduce((a, c) => a + Number(c.visitors || 0), 0), 1);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  if (isModerator) return null;

  return (
    <div className="mb-20 space-y-4 lg:mb-5" data-testid="admin-control-center-dashboard">
      {/* Context bar — role · country · date */}
      <div
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2.5 text-sm shadow-sm"
        data-testid="admin-control-context-bar"
      >
        <Badge className="border-0 bg-[hsl(152,65%,18%)] text-white hover:bg-[hsl(152,65%,18%)]">
          {isSuperAdmin
            ? t("adminNav.roleSuper", { defaultValue: "Super Admin" })
            : t("adminNav.roleStaff", { defaultValue: "Admin" })}
        </Badge>
        {canSelectAll ? (
          <div className="min-w-[160px] flex-1 sm:flex-none">
            <MobileSelect
              value={selectedCountry ?? "all"}
              onValueChange={(v) => setSelectedCountry(v === "all" ? null : v)}
              placeholder={`🌍 ${t("home.allCountriesDesc", "All Countries")}`}
              options={[
                { value: "all", label: `🌍 ${t("home.allCountriesDesc", "All Countries")}` },
                ...pickerCountries.map((c) => ({
                  value: c,
                  label: `${COUNTRY_FLAGS[c] ?? ""} ${c}`,
                })),
              ]}
              className="h-8 w-full text-xs"
              data-testid="admin-control-country-select"
            />
          </div>
        ) : effectiveCountry ? (
          <span className="text-xs font-semibold text-muted-foreground">
            {COUNTRY_FLAGS[effectiveCountry] ?? ""} {effectiveCountry}
          </span>
        ) : null}
        <span className="ml-auto text-xs font-medium text-muted-foreground tabular-nums">
          {todayLabel}
        </span>
      </div>

      {/* Title */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-foreground">
            {t("adminControl.title", { defaultValue: "Command Center" })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("adminControl.subtitle", { defaultValue: "Real-time overview of Flexa Market" })}
          </p>
        </div>
        <Badge variant="outline" className="text-[10px] font-bold uppercase tracking-wide">
          {t("adminControl.realDataBadge", { defaultValue: "LIVE DATA" })}
        </Badge>
      </div>

      {/* Hero — Total Registered Users (always global for Super Admin; clickable → Users) */}
      <Link
        href="/admin/users"
        className="block rounded-3xl border border-[hsl(152,65%,18%)]/25 bg-gradient-to-br from-[hsl(152,65%,18%)] via-[hsl(152,55%,22%)] to-[hsl(152,45%,28%)] p-5 text-white shadow-md transition hover:brightness-105 sm:p-6"
        data-testid="admin-global-registered-users-card"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">
              {isSuperAdmin
                ? t("adminControl.globalRegistered", { defaultValue: "Total registered users · all countries & modules" })
                : t("adminControl.scopedRegistered", { defaultValue: "Registered users · your scope" })}
            </p>
            <p className="mt-2 text-4xl font-black tabular-nums tracking-tight sm:text-5xl" data-testid="admin-global-registered-users-value">
              {fmtInt(s?.globalTotalRegisteredUsers ?? s?.totalUsers)}
            </p>
            <p className="mt-2 max-w-xl text-xs text-white/75">
              {t("adminControl.uniqueAccountsHint", {
                defaultValue: "Unique accounts only — a user in multiple Flexa modules is counted once. Excludes anonymized deleted accounts.",
              })}
            </p>
            {statsCountry && (
              <p className="mt-2 text-xs font-semibold text-emerald-100">
                {t("adminControl.filteredNote", { defaultValue: "Country filter active below" })}: {COUNTRY_FLAGS[statsCountry] ?? ""} {statsCountry}
                {" · "}
                {t("adminControl.filteredCount", { defaultValue: "Filtered registered" })}: {fmtInt(s?.totalUsers)}
              </p>
            )}
          </div>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15">
            <Users className="h-6 w-6" />
          </span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-xs font-semibold text-white/90">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1">
            <Wifi className="h-3.5 w-3.5" />
            {fmtInt(onlineUsersLive)} {t("adminControl.onlineNow", { defaultValue: "online now" })}
          </span>
          <span className="inline-flex items-center gap-1 text-white/80">
            {t("adminControl.openUsers", { defaultValue: "Open Users" })}
            <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </Link>

      {/* User metrics — DB-backed; no fabricated growth % */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" data-testid="admin-user-metrics-grid">
        <KpiTile label={t("adminControl.onlineUsers", { defaultValue: "Online users" })} value={fmtInt(onlineUsersLive)} tone="blue" icon={Wifi} />
        <KpiTile label={t("adminControl.activeUsers", { defaultValue: "Active users (30d)" })} value={fmtInt(s?.activeUsers)} tone="green" icon={Activity} />
        <KpiTile label={t("adminControl.newToday", { defaultValue: "New today" })} value={fmtInt(s?.newRegistrationsToday)} tone="orange" icon={Users} />
        <KpiTile label={t("adminControl.newWeek", { defaultValue: "New this week" })} value={fmtInt(s?.newRegistrationsThisWeek)} tone="purple" icon={Users} />
        <KpiTile label={t("adminControl.newMonth", { defaultValue: "New this month" })} value={fmtInt(s?.newRegistrationsThisMonth)} tone="green" icon={Users} />
        <KpiTile label={t("adminControl.buyers", { defaultValue: "Registered buyers" })} value={fmtInt(s?.registeredBuyers)} tone="blue" icon={ShoppingBag} />
        <KpiTile label={t("adminControl.sellers", { defaultValue: "Registered sellers" })} value={fmtInt(s?.registeredSellers)} tone="orange" icon={Package} />
        <KpiTile label={t("adminControl.verifiedUsers", { defaultValue: "Verified users" })} value={fmtInt(s?.verifiedUsers ?? s?.verifiedSellers)} tone="purple" icon={UserCheck} />
        <KpiTile label={t("adminControl.suspended", { defaultValue: "Suspended accounts" })} value={fmtInt(s?.suspendedAccounts)} tone="orange" icon={UserX} />
        <KpiTile
          label={t("adminControl.anonVisitors", { defaultValue: "Anonymous visitors (today)" })}
          value={fmtInt(traffic?.guestVisitors ?? traffic?.visitsToday)}
          tone="blue"
          icon={Users}
        />
        <KpiTile
          label={t("adminControl.orders", { defaultValue: "Orders" })}
          value={fmtInt(s?.totalOrders ?? revenueQ.data?.summary?.orderCount)}
          tone="green"
          icon={ShoppingBag}
        />
        <KpiTile
          label={t("adminControl.gmv", { defaultValue: "GMV (confirmed)" })}
          value={isSuperAdmin ? fmtMoney(s?.gmv) : "—"}
          tone="purple"
          icon={CreditCard}
        />
      </div>

      {/* Country distribution */}
      {(s?.usersByCountry?.length ?? 0) > 0 && (
        <section className="rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4" data-testid="admin-users-by-country">
          <h3 className="mb-1 text-sm font-black text-foreground">
            {t("adminControl.usersByCountry", { defaultValue: "User distribution by country" })}
          </h3>
          <p className="mb-3 text-[11px] text-muted-foreground">
            {t("adminControl.usersByCountryHint", {
              defaultValue: "Registered accounts only. Percentages are of visible registered users, not visitors.",
            })}
          </p>
          <div className="space-y-2">
            {s!.usersByCountry!.slice(0, 12).map((row) => (
              <div key={row.country} className="flex items-center gap-3">
                <span className="w-36 shrink-0 truncate text-sm font-semibold text-foreground">
                  {COUNTRY_FLAGS[row.country] ?? "🏳️"} {row.country}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[hsl(152,65%,28%)]"
                    style={{ width: `${Math.min(100, Math.max(0, row.percent))}%` }}
                  />
                </div>
                <span className="w-24 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                  {fmtInt(row.count)} · {row.percent}%
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Time filters for traffic / revenue panels */}
      <div className="flex gap-1.5 overflow-x-auto scrollbar-none" data-testid="admin-period-tabs">
        {([
          ["today", t("adminControl.periodToday", { defaultValue: "Today" })],
          ["7d", t("adminControl.period7d", { defaultValue: "7 Days" })],
          ["30d", t("adminControl.period30d", { defaultValue: "30 Days" })],
          ["year", t("adminControl.periodYear", { defaultValue: "Year" })],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPeriod(id)}
            className={cn(
              "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors",
              period === id
                ? "bg-[hsl(152,65%,18%)] text-white"
                : "border border-border bg-card text-foreground hover:bg-muted/60",
            )}
            data-testid={`admin-period-${id}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Traffic / commerce KPIs (separate from registered-user hero) */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiTile
          label={t("adminControl.visitors", { defaultValue: "Visitors (traffic)" })}
          value={trafficQ.data?.trafficRestricted ? "—" : fmtInt(visitors)}
          delta={period === "today" ? pctDelta(Number(visitors), Number(visitorsPrev)) : null}
          tone="green"
          icon={Users}
        />
        <KpiTile
          label={t("adminControl.activeNow", { defaultValue: "Traffic active now" })}
          value={fmtInt(traffic?.activeNow ?? traffic?.activeSessions ?? onlineUsersLive)}
          tone="blue"
          icon={Wifi}
        />
        <KpiTile
          label={t("adminControl.revenue", { defaultValue: "Net platform revenue" })}
          value={isSuperAdmin
            ? fmtMoney(s?.netPlatformRevenue ?? s?.promotionalRevenue ?? revenueQ.data?.summary?.totalRevenue)
            : "—"}
          tone="purple"
          icon={Banknote}
        />
        <KpiTile
          label={t("adminControl.new7d", { defaultValue: "New registrations (7d)" })}
          value={fmtInt(s?.newRegistrations)}
          tone="orange"
          icon={Activity}
        />
      </div>

      {/* Visitors overview chart */}
      <section className="rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4" data-testid="admin-visitors-chart">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-foreground">
              {t("adminControl.visitorsOverview", { defaultValue: "Visitors Overview" })}
            </h3>
            <p className="text-[11px] text-muted-foreground">
              {t("adminControl.uniqueHint", {
                defaultValue: "Unique visitors (guests + registered). Refreshes are not new uniques.",
              })}
            </p>
          </div>
          <Badge variant="outline" className="text-[10px]">{period === "today" ? "Today" : period}</Badge>
        </div>
        <div className="h-44 w-full min-w-0">
          {trafficQ.data?.trafficRestricted ? (
            <p role="status">Estatistik trafik yo pa disponib pou zòn sa a.</p>
          ) : trafficQ.isLoading ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">Loading…</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="flexaVisitFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(152,65%,28%)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="hsl(152,65%,28%)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis width={28} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", fontSize: 12 }}
                  formatter={(v: number) => [v.toLocaleString(), "Unique visitors"]}
                />
                <Area
                  type="monotone"
                  dataKey="visits"
                  stroke="hsl(152,65%,22%)"
                  strokeWidth={2}
                  fill="url(#flexaVisitFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
          <StatPill label="Sessions" value={fmtInt(traffic?.rangeSessions)} />
          <StatPill label="Page views" value={fmtInt(traffic?.rangePageViews)} />
          <StatPill label="Product views" value={fmtInt(traffic?.rangeProductViews)} />
          <StatPill label="Online users" value={fmtInt(traffic?.onlineUsers)} />
        </div>
      </section>

      {/* Traffic breakdown */}
      <section className="rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4" data-testid="admin-traffic-breakdown">
        <h3 className="mb-3 text-sm font-black">
          {t("adminControl.trafficBreakdown", { defaultValue: "Traffic Breakdown" })}
        </h3>
        <BreakdownRow
          label={t("adminControl.guests", { defaultValue: "Guests" })}
          count={guests}
          pct={guestPct}
          barClass="bg-emerald-300"
        />
        <BreakdownRow
          label={t("adminControl.registered", { defaultValue: "Registered" })}
          count={registered}
          pct={regPct}
          barClass="bg-[hsl(152,65%,22%)]"
          className="mt-3"
        />
      </section>

      {/* Top countries */}
      <section className="rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4" data-testid="admin-top-countries">
        <h3 className="mb-3 text-sm font-black">
          {t("adminControl.topCountries", { defaultValue: "Top Countries (Visitors)" })}
        </h3>
        {countries.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t("adminControl.noCountryData", {
              defaultValue: "Country distribution appears as visitor beacons collect CF/geo signals.",
            })}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {countries.slice(0, 5).map((c) => {
              const pct = Math.round((Number(c.visitors) / countryTotal) * 1000) / 10;
              return (
                <li key={c.country} className="flex items-center gap-2 text-sm">
                  <span className="w-6 text-base">{COUNTRY_FLAGS[c.country] ?? "🌍"}</span>
                  <span className="min-w-0 flex-1 font-semibold">{c.country}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{fmtInt(c.visitors)}</span>
                  <span className="w-12 text-right text-xs font-bold tabular-nums">{pct}%</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Push CTA */}
      <Link
        href="/admin/push-notifications"
        className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 shadow-sm transition-colors hover:bg-emerald-100 dark:border-emerald-900/40 dark:bg-emerald-950/40 dark:text-emerald-50"
        data-testid="admin-push-cta"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[hsl(152,65%,22%)] text-white">
          <Send className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-black">
            {t("adminControl.sendPush", { defaultValue: "Send Push Notification" })}
          </span>
          <span className="block text-[11px] opacity-80">
            {t("adminControl.sendPushSub", { defaultValue: "Target by country, region or all users." })}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0" />
      </Link>

      {/* Module grid */}
      <section className="space-y-2" data-testid="admin-module-grid">
        <h3 className="text-sm font-black">
          {t("adminControl.modules", { defaultValue: "Modules" })}
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <ModuleCard href="/admin/services/live" title="Live Service Monitoring" desc="Bookings, PINs & safety alerts" icon={Activity} color="bg-orange-600" />
          <ModuleCard href="/admin/autoparts" title="Flexa Autoparts" desc="Store applications & catalog" icon={Car} color="bg-[hsl(152,55%,22%)]" />
          <ModuleCard href="/admin/wholesale" title="Flexa Wholesale" desc="Depots, quotes, paid orders & disputes" icon={Package} color="bg-[hsl(152,40%,28%)]" />
          <ModuleCard href="/admin/push-notifications" title="Push Notifications" desc="Campaigns & alerts" icon={BellRing} color="bg-emerald-600" />
          {isSuperAdmin && <ModuleCard href="/admin/stripe-transactions" title="Stripe Payments" desc="Charges & payouts" icon={CreditCard} color="bg-slate-800" />}
          {isSuperAdmin && <ModuleCard href="/admin?tab=payments" title="Refunds & Disputes" desc="Payment recovery" icon={RotateCcw} color="bg-violet-600" />}
          <ModuleCard href="/admin?tab=boosts" title="Promotional Videos" desc="Discover & analytics" icon={Film} color="bg-pink-600" />
          <ModuleCard href="/admin/deliveries" title="Deliveries" desc="Drivers & tracking" icon={Truck} color="bg-orange-500" />
          <ModuleCard href="/admin/support" title="Support & Tickets" desc="Live help desk" icon={Headphones} color="bg-sky-500" />
          <ModuleCard href="/admin/users" title="Users" desc="Accounts & roles" icon={Users} color="bg-teal-600" />
          {isSuperAdmin && <ModuleCard href="/admin/team" title="Admin Team" desc="Staff & scopes" icon={Shield} color="bg-indigo-500" />}
          <ModuleCard href="/admin/listings" title="Listings" desc="Catalog moderation" icon={Package} color="bg-[hsl(152,65%,28%)]" />
          <ModuleCard href="/admin/operations" title="Operations" desc="Queue & appeals" icon={ShoppingBag} color="bg-amber-600" />
        </div>
      </section>

      {trafficQ.data?.note && (
        <p className="text-[10px] leading-relaxed text-muted-foreground" data-testid="admin-analytics-note">
          {trafficQ.data.note}
        </p>
      )}
    </div>
  );
}

function StatPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-muted/30 px-2.5 py-1.5">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-bold tabular-nums">{value}</p>
    </div>
  );
}

function BreakdownRow({
  label,
  count,
  pct,
  barClass,
  className,
}: {
  label: string;
  count: number;
  pct: number;
  barClass: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="tabular-nums text-muted-foreground">
          {fmtInt(count)} <span className="font-bold text-foreground">({pct}%)</span>
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all", barClass)} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
      </div>
    </div>
  );
}
