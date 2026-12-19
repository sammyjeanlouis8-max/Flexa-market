import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useAdminControl, type PeriodKey } from "@/context/AdminControlContext";
import { COMMAND_MODULES, moduleVisible, adminPathAllowed } from "@/lib/adminModules";
import { adminSurface } from "@/lib/adminTheme";
import { useMusicEnabled } from "@/lib/musicFeature";
import { useTheme } from "@/context/ThemeContext";
import { COUNTRY_FLAGS } from "@/lib/countries";

import { fetchAdminOnlineCount } from "@/lib/adminApi";
import { apiRequest } from "@/lib/request";
import colors from "@/constants/colors";

type TrafficResponse = {
  trafficRestricted?: boolean;
  summary: {
    visitsToday?: number;
    visitsYesterday?: number;
    visitsThisWeek?: number;
    visitsLastWeek?: number;
    visitsThisMonth?: number;
    visitsLastMonth?: number;
    visitsAllTime?: number;
    onlineUsers?: number;
    activeSessions?: number;
    activeNow?: number;
    rangeUniqueVisitors?: number;
    rangeSessions?: number;
    rangePageViews?: number;
    rangeProductViews?: number;
    guestVisitors?: number;
    registeredVisitors?: number;
  };
  series?: { date: string; visits: number }[];
  countries?: { country: string; visitors: number }[];
  note?: string;
};

type PlatformRevenue = {
  summary?: { totalRevenue?: number; orderCount?: number };
};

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
  icon,
  onPress,
  unavailable,
}: {
  label: string;
  value: string;
  delta?: number | null;
  tone: "green" | "blue" | "orange" | "purple";
  icon: React.ComponentProps<typeof Feather>["name"];
  onPress?: () => void;
  unavailable?: boolean;
}) {
  const { isDark } = useTheme();
  const tones = {
    green: { bg: "#ECFDF5", border: "#A7F3D0", fg: "#064E3B", iconBg: "#059669" },
    blue: { bg: "#F0F9FF", border: "#BAE6FD", fg: "#0C4A6E", iconBg: "#0284C7" },
    orange: { bg: "#FFF7ED", border: "#FED7AA", fg: "#7C2D12", iconBg: "#F97316" },
    purple: { bg: "#F5F3FF", border: "#DDD6FE", fg: "#4C1D95", iconBg: "#7C3AED" },
  }[tone];
  const display = unavailable ? "N/A" : value;
  const tileBg = isDark ? "#111827" : tones.bg;
  const tileBorder = isDark ? "#1F2937" : tones.border;
  const tileFg = isDark ? "#F8FAFC" : tones.fg;
  const Inner = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={[styles.kpiLabel, { flex: 1 }, { color: isDark ? "#CBD5E1" : tones.fg }]}>{label}</Text>
        <View style={[styles.kpiIcon, { backgroundColor: tones.iconBg }]}>
          <Feather name={icon} size={16} color="#fff" />
        </View>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.kpiValue, { color: unavailable ? "#94A3B8" : tileFg, fontSize: unavailable ? 18 : 24 }]}>{display}</Text>
      {delta != null && !unavailable ? (
        <Text style={[styles.kpiDelta, { color: delta < 0 ? (isDark ? "#FDA4AF" : "#A31938") : (isDark ? "#86EFAC" : "#065F46") }]}>
          {delta < 0 ? "↘ " : delta > 0 ? "↗ +" : ""}
          {delta}%
        </Text>
      ) : null}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        style={[styles.kpi, { backgroundColor: tileBg, borderColor: tileBorder }]}
        onPress={onPress}
      >
        {Inner}
      </Pressable>
    );
  }
  return (
    <View style={[styles.kpi, { backgroundColor: tileBg, borderColor: tileBorder }]}>
      {Inner}
    </View>
  );
}

function SimpleChart({ series }: { series: { date: string; visits: number }[] }) {
  const max = Math.max(1, ...series.map((s) => s.visits));
  if (!series.length) {
    return <Text style={styles.muted}>No visitor series for this period.</Text>;
  }
  const barMax = 100;
  return (
    <View style={styles.chartRow}>
      {series.slice(-12).map((s) => {
        const h = Math.max(6, Math.round((s.visits / max) * barMax));
        return (
          <View key={s.date} style={styles.chartCol}>
            <View style={styles.chartBarTrack}>
              <View style={[styles.chartBar, { height: h }]} />
            </View>
            <Text style={styles.chartTick}>{s.date.slice(5)}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function CommandCenterDashboard() {
  const router = useRouter();
  const { token } = useAuth();
  const {
    me,
    role,
    roleLabel,
    isSuperAdmin,
    can,
    selectedCountry,
    setSelectedCountry,
    effectiveCountry,
    pickerCountries,
    canSelectAll,
    period,
    setPeriod,
    isModerator,
  } = useAdminControl();

  const [traffic, setTraffic] = useState<TrafficResponse | null>(null);
  const [revenue, setRevenue] = useState<PlatformRevenue | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [statsFailed, setStatsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [countryOpen, setCountryOpen] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<number | null>(null);
  const [deliveryCount, setDeliveryCount] = useState<number | null>(null);
  const [supportCount, setSupportCount] = useState<number | null>(null);
  const [appealCount, setAppealCount] = useState<number | null>(null);
  const { isDark } = useTheme();
  const surface = adminSurface(isDark);
  const musicOn = useMusicEnabled();

  const periodDays = period === "today" ? 1 : period === "7d" ? 7 : period === "30d" ? 30 : 365;

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token || role === "support") return;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      try {
        const tasks: Promise<void>[] = [];
        tasks.push(
          apiRequest(effectiveCountry ? `/admin/stats?country=${encodeURIComponent(effectiveCountry)}` : "/admin/stats", { token })
            .then((s) => {
              setStats(s);
              setStatsFailed(false);
              setSyncedAt((s as any)?.syncedAt || new Date().toISOString());
            })
            .catch(() => {
              setStats(null);
              setStatsFailed(true);
            }),
        );
        if (!isModerator && !effectiveCountry) {
          tasks.push(
            apiRequest<TrafficResponse>(
              `/admin/analytics/traffic?period=${period}&days=${periodDays}`,
              { token },
            )
              .then((t) => setTraffic(t))
              .catch(() => setTraffic(null)),
          );
        }
        if (isSuperAdmin) {
          const revPeriod = period;
          tasks.push(
            apiRequest<PlatformRevenue>(`/admin/platform-revenue?period=${revPeriod}`, { token })
              .then((r) => setRevenue(r))
              .catch(() => setRevenue(null)),
          );
        } else {
          setRevenue(null);
        }
        if (!isModerator) {
          const deliveryPath = effectiveCountry
            ? `/admin/delivery/list?limit=50&country=${encodeURIComponent(effectiveCountry)}`
            : "/admin/delivery/list?limit=50";
          tasks.push(
            apiRequest<any>(deliveryPath, { token })
              .then((res) => {
                const rows = Array.isArray(res) ? res : res?.deliveries ?? [];
                setDeliveryCount(Array.isArray(rows) ? rows.length : null);
              })
              .catch(() => setDeliveryCount(null)),
          );
          tasks.push(
            apiRequest<any>("/support/threads?all=1", { token })
              .then((res) => setSupportCount(Array.isArray(res) ? res.length : null))
              .catch(() => setSupportCount(null)),
          );
        }
        if (!isModerator) {
          tasks.push(
            apiRequest<any>("/admin/appeals", { token })
              .then((res) => {
                const rows = Array.isArray(res) ? res : res?.appeals ?? [];
                setAppealCount(Array.isArray(rows) ? rows.length : null);
              })
              .catch(() => setAppealCount(null)),
          );
        }
        await Promise.all(tasks);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load dashboard");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, period, periodDays, isModerator, isSuperAdmin, effectiveCountry, role],
  );

  useEffect(() => {
    void load();
  }, [load, effectiveCountry]);

  // Controlled polling — refresh Command Center every 60s while mounted.
  useEffect(() => {
    if (!token) return;
    const id = setInterval(() => {
      void load("refresh");
    }, 60_000);
    return () => clearInterval(id);
  }, [token, load]);

  // Lightweight online presence — poll every 30s without full stats reload.
  useEffect(() => {
    if (!token || role === "support") return;
    setOnlineUsers(null);
    if (effectiveCountry || isModerator) return;
    let cancelled = false;
    const refreshOnline = async () => {
      try {
        const n = await fetchAdminOnlineCount({ token });
        if (!cancelled) setOnlineUsers(n);
      } catch {
        // Keep last known online count.
      }
    };
    void refreshOnline();
    const id = setInterval(() => {
      void refreshOnline();
    }, 30_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [token, role, effectiveCountry, isModerator]);

  const trafficRestricted = !!effectiveCountry || !!traffic?.trafficRestricted;
  const summary = trafficRestricted ? undefined : traffic?.summary;
  const visitors = summary?.rangeUniqueVisitors ?? 0;
  const visitorsPrev = summary?.visitsYesterday ?? 0;

  const guests = summary?.guestVisitors ?? 0;
  const registered = summary?.registeredVisitors ?? 0;
  const guestRegTotal = Math.max(guests + registered, 1);
  const guestPct = Math.round((guests / guestRegTotal) * 100);
  const regPct = Math.max(0, 100 - guestPct);
  const countries =
    (traffic?.countries?.length ? traffic.countries : null) ||
    (Array.isArray(stats?.countries) ? stats.countries : []) ||
    [];
  const countryTotal = Math.max(
    countries.reduce((a: number, c: { visitors?: number }) => a + Number(c.visitors || 0), 0),
    1,
  );
  const statsUnavailable = statsFailed && !stats;

  const modules = useMemo(
    () => COMMAND_MODULES.filter((m) => moduleVisible(m, role, can, isSuperAdmin) && (m.slug !== "music" || musicOn)),
    [role, can, isSuperAdmin, musicOn],
  );
  const registeredUsers = stats?.filteredActive || effectiveCountry
    ? stats?.totalUsers
    : (stats?.globalTotalRegisteredUsers ?? stats?.totalUsers);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const scopeCaption = canSelectAll
    ? selectedCountry
      ? selectedCountry
      : "All Countries"
    : effectiveCountry || me?.scopeLevel || "Assigned scope";

  if (role === "support") return (
    <View style={styles.pad}>
      <Text style={styles.pageTitle}>Support</Text>
      {modules.map(m => <Pressable key={m.slug} style={styles.pushCta} onPress={() => router.push(m.href as any)}>
        <Text style={styles.pushTitle}>{m.title}</Text>
      </Pressable>)}
    </View>
  );
  return (
    <ScrollView
      style={{ backgroundColor: surface.bg }}
      contentContainerStyle={styles.pad}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void load("refresh")}
          tintColor={colors.flexaGreen}
        />
      }
    >
      <Text style={[styles.pageTitle, { color: surface.text }]}>{isSuperAdmin ? "Global overview" : isModerator ? "Moderation" : "Operations"}</Text>
      <Text style={[styles.pageSub, { color: surface.muted }]}>
        {roleLabel} — {isSuperAdmin ? "full access" : scopeCaption}
      </Text>

      <View style={[styles.contextBar, { backgroundColor: surface.card, borderColor: surface.border }]}>
        <View style={styles.rolePill}>
          <Feather name="shield" size={12} color="#fff" />
          <Text style={styles.rolePillText}>{roleLabel}</Text>
        </View>
        {canSelectAll ? (
          <Pressable style={[styles.countryPill, { backgroundColor: surface.chip, borderColor: surface.border }]} onPress={() => setCountryOpen((v) => !v)}>
            <Feather name="globe" size={14} color="#0F172A" />
            <Text style={[styles.countryPillText, { color: surface.text }]}>
              {selectedCountry
                ? `${COUNTRY_FLAGS[selectedCountry] ?? ""} ${selectedCountry}`
                : "🌍 All Countries"}
            </Text>
            <Feather name="chevron-down" size={14} color="#64748B" />
          </Pressable>
        ) : effectiveCountry ? (
          <Text style={styles.lockedCountry}>
            {COUNTRY_FLAGS[effectiveCountry] ?? ""} {effectiveCountry}
          </Text>
        ) : null}
        <Text style={styles.dateLabel}>{todayLabel}</Text>
      </View>

      {countryOpen && canSelectAll ? (
        <View style={styles.countryMenu}>
          <Pressable
            style={styles.countryItem}
            onPress={() => {
              setSelectedCountry(null);
              setCountryOpen(false);
            }}
          >
            <Text style={styles.countryItemText}>🌍 All Countries</Text>
          </Pressable>
          {pickerCountries.map((c) => (
            <Pressable
              key={c}
              style={styles.countryItem}
              onPress={() => {
                setSelectedCountry(c);
                setCountryOpen(false);
              }}
            >
              <Text style={styles.countryItemText}>
                {COUNTRY_FLAGS[c] ?? ""} {c}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Text style={styles.hint}>
        Live metrics from Flexa Market. A dash means the service did not return that figure.
      </Text>

      <View style={styles.periodRow}>
        {(
          [
            ["today", "Today"],
            ["7d", "7 Days"],
            ["30d", "30 Days"],
            ["year", "Year"],
          ] as [PeriodKey, string][]
        ).map(([id, label]) => (
          <Pressable
            key={id}
            style={[styles.periodChip, { backgroundColor: period === id ? colors.flexaGreen : surface.card, borderColor: surface.border }, period === id && styles.periodChipOn]}
            onPress={() => setPeriod(id)}
          >
            <Text style={[styles.periodText, { color: period === id ? "#fff" : surface.text }, period === id && styles.periodTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={() => void load()}>
            <Text style={styles.retry}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Pressable
            onPress={() => router.push("/admin/users" as any)}
            disabled={!adminPathAllowed("/admin/users", role, can)}
            style={styles.heroCard}
            accessibilityRole="button"
            testID="admin-global-registered-users-card"
          >
            <Text style={styles.heroEyebrow}>
              {effectiveCountry ? `Registered users · ${effectiveCountry}` : "Total registered users"}
            </Text>
            <Text style={styles.heroValue} testID="admin-global-registered-users-value">
              {fmtInt(registeredUsers)}
            </Text>
            <Text style={styles.heroHint}>
              {effectiveCountry ? "Accounts in the selected country" : "Unique accounts across the platform"} · tap to open Users
            </Text>
            {(onlineUsers ?? summary?.activeNow ?? summary?.activeSessions ?? summary?.onlineUsers ?? stats?.onlineUsers) != null ? (
            <View style={styles.heroOnlineRow}>
              <Feather name="wifi" size={14} color="#D1FAE5" />
              <Text style={styles.heroOnline}>
                {fmtInt(
                  onlineUsers ??
                    summary?.activeNow ??
                    summary?.activeSessions ??
                    summary?.onlineUsers ??
                    stats?.onlineUsers,
                )}{" "}
                online now
              </Text>
            </View>
            ) : (
            <Text style={styles.heroHint}>Online count is not available for this country view.</Text>
            )}
          </Pressable>

          <View style={styles.kpiGrid}>
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label="USERS"
              value={fmtInt(registeredUsers)}
              unavailable={statsUnavailable}
              tone="green"
              icon="users"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/activity", role, can) && (<KpiTile
              label="ONLINE NOW"
              value={fmtInt(
                onlineUsers ??
                  summary?.activeNow ??
                  summary?.activeSessions ??
                  summary?.onlineUsers ??
                  stats?.onlineUsers,
              )}
              unavailable={trafficRestricted || (statsUnavailable && summary == null && onlineUsers == null)}
              tone="blue"
              icon="wifi"
              onPress={() => router.push("/admin/activity" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label="ACTIVE 30D"
              value={fmtInt(stats?.activeUsers)}
              unavailable={statsUnavailable}
              tone="green"
              icon="activity"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label="NEW THIS WEEK"
              value={fmtInt(stats?.newRegistrationsThisWeek)}
              unavailable={statsUnavailable}
              tone="blue"
              icon="trending-up"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label="NEW THIS MONTH"
              value={fmtInt(stats?.newRegistrationsThisMonth)}
              unavailable={statsUnavailable}
              tone="purple"
              icon="bar-chart-2"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label="NEW TODAY"
              value={fmtInt(stats?.newRegistrationsToday)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="user"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label="SELLERS"
              value={fmtInt(stats?.registeredSellers)}
              unavailable={statsUnavailable}
              tone="green"
              icon="shopping-bag"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/listings", role, can) && (<KpiTile
              label="LISTINGS"
              value={fmtInt(stats?.activeListings ?? stats?.totalListings)}
              unavailable={statsUnavailable}
              tone="blue"
              icon="package"
              onPress={() => router.push("/admin/listings" as any)}
            />)}
            {adminPathAllowed("/admin/signalements", role, can) && (<KpiTile
              label="PENDING LISTINGS"
              value={fmtInt(stats?.pendingListings)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="flag"
              onPress={() => router.push("/admin/signalements" as any)}
            />)}
            {adminPathAllowed("/admin/orders", role, can) && (<KpiTile
              label="ORDERS"
              value={fmtInt(stats?.totalOrders)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="box"
              onPress={() => router.push("/admin/orders" as any)}
            />)}
            {adminPathAllowed("/admin/deliveries", role, can) && (<KpiTile
              label="DELIVERIES"
              value={fmtInt(deliveryCount)}
              unavailable={deliveryCount == null}
              tone="blue"
              icon="truck"
              onPress={() => router.push("/admin/deliveries" as any)}
            />)}
            {adminPathAllowed("/admin/boosts", role, can) && (<KpiTile
              label="BOOSTS"
              value={fmtInt(stats?.activeAdvertisements ?? stats?.boostedListings)}
              unavailable={statsUnavailable}
              tone="purple"
              icon="zap"
              onPress={() => router.push("/admin/boosts" as any)}
            />)}
            {adminPathAllowed("/admin/promo-videos", role, can) && (<KpiTile
              label="FEATURED"
              value={fmtInt(stats?.featuredListings)}
              unavailable={statsUnavailable}
              tone="purple"
              icon="star"
              onPress={() => router.push("/admin/listings" as any)}
            />)}
            {adminPathAllowed("/admin/vip-subscriptions", role, can) && (<KpiTile
              label="SUBSCRIPTIONS"
              value={fmtInt(stats?.activeSubscriptions)}
              unavailable={statsUnavailable}
              tone="green"
              icon="star"
              onPress={() => router.push("/admin/vip-subscriptions" as any)}
            />)}
            {adminPathAllowed("/admin/support", role, can) && (<KpiTile
              label="SUPPORT"
              value={fmtInt(supportCount)}
              unavailable={supportCount == null}
              tone="blue"
              icon="headphones"
              onPress={() => router.push("/admin/support" as any)}
            />)}
            {adminPathAllowed("/admin/appeals", role, can) && (<KpiTile
              label="APPEALS"
              value={fmtInt(appealCount)}
              unavailable={appealCount == null}
              tone="orange"
              icon="alert-circle"
              onPress={() => router.push("/admin/appeals" as any)}
            />)}
            {adminPathAllowed("/admin/flagged", role, can) && (<KpiTile
              label="SECURITY"
              value={fmtInt(stats?.criticalSecurityAlerts ?? stats?.flaggedUsers)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="shield"
              onPress={() => router.push("/admin/flagged" as any)}
            />)}
            {adminPathAllowed("/admin/analytics", role, can) && (<KpiTile
              label="VISITORS"
              value={fmtInt(visitors)}
              delta={period === "today" ? pctDelta(Number(visitors), Number(visitorsPrev)) : null}
              unavailable={trafficRestricted || (!traffic && !isModerator)}
              tone="green"
              icon="globe"
              onPress={() => router.push("/admin/analytics" as any)}
            />)}
            {isSuperAdmin && (<KpiTile
              label="REVENUE"
              value={isSuperAdmin ? fmtMoney(revenue?.summary?.totalRevenue ?? stats?.totalRevenue) : "—"}
              unavailable={isSuperAdmin && !revenue && stats?.totalRevenue == null}
              tone="purple"
              icon="dollar-sign"
              onPress={() => router.push("/admin/payments" as any)}
            />)}
          </View>

          {!isModerator && trafficRestricted && <Text style={styles.muted}>Traffic statistics are not available for this country view.</Text>}
          {syncedAt ? (
            <Text style={styles.muted}>
              Last sync · {new Date(syncedAt).toLocaleString()} · pull to refresh
            </Text>
          ) : null}

          {!isModerator && !trafficRestricted ? (
            <View style={styles.card}>
              <View style={styles.cardHead}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Visitors Overview</Text>
                  <Text style={styles.muted}>
                    Unique visitors (guests + registered). Refreshes are not new uniques.
                  </Text>
                </View>
                <View style={styles.miniPill}>
                  <Text style={styles.miniPillText}>
                    {period === "today" ? "Today" : period}
                  </Text>
                </View>
              </View>
              <SimpleChart series={traffic?.series ?? []} />
              <View style={styles.statPills}>
                {[
                  ["SESSIONS", summary?.rangeSessions],
                  ["PAGE VIEWS", summary?.rangePageViews],
                  ["PRODUCT VIEWS", summary?.rangeProductViews],
                  ["ONLINE USERS", summary?.onlineUsers],
                ].map(([label, value]) => (
                  <View key={String(label)} style={styles.statPill}>
                    <Text style={styles.statPillLabel}>{label}</Text>
                    <Text style={styles.statPillValue}>{fmtInt(value as number)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {!isModerator && !trafficRestricted ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Traffic Breakdown</Text>
              {[
                ["Guests", guests, guestPct, "#6EE7B7"],
                ["Registered", registered, regPct, colors.flexaGreen],
              ].map(([label, count, pct, bar]) => (
                <View key={String(label)} style={{ marginTop: 10 }}>
                  <View style={styles.breakRow}>
                    <Text style={styles.breakLabel}>{label as string}</Text>
                    <Text style={styles.muted}>
                      {fmtInt(count as number)}{" "}
                      <Text style={{ fontWeight: "800", color: "#0F172A" }}>({pct as number}%)</Text>
                    </Text>
                  </View>
                  <View style={styles.breakTrack}>
                    <View
                      style={[
                        styles.breakFill,
                        {
                          width: `${Math.min(100, Math.max(0, pct as number))}%`,
                          backgroundColor: bar as string,
                        },
                      ]}
                    />
                  </View>
                </View>
              ))}
            </View>
          ) : null}

          {!isModerator && !trafficRestricted ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Top Countries (Visitors)</Text>
              {countries.length === 0 ? (
                <Text style={styles.muted}>
                  Country distribution appears as visitor beacons collect geo signals.
                </Text>
              ) : (
                countries.slice(0, 5).map((c: { country: string; visitors: number; iso?: string | null }) => {
                  const pct = Math.round((Number(c.visitors) / countryTotal) * 1000) / 10;
                  const flag =
                    COUNTRY_FLAGS[c.country] ||
                    (c.iso ? COUNTRY_FLAGS[c.iso] : undefined) ||
                    "🌍";
                  return (
                    <View key={`${c.iso || c.country}`} style={styles.countryRow}>
                      <Text style={{ width: 28, fontSize: 16 }}>{flag}</Text>
                      <Text style={[styles.breakLabel, { flex: 1 }]}>
                        {c.country}
                        {c.iso ? ` (${c.iso})` : ""}
                      </Text>
                      <Text style={styles.muted}>{fmtInt(c.visitors)}</Text>
                      <Text style={styles.pct}>{pct}%</Text>
                    </View>
                  );
                })
              )}
            </View>
          ) : null}

          {adminPathAllowed("/admin/push-notifications", role, can) && (<Pressable
            style={styles.pushCta}
            onPress={() => router.push("/admin/push-notifications")}
          >
            <View style={styles.pushIcon}>
              <Feather name="send" size={18} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.pushTitle}>Send Push Notification</Text>
              <Text style={styles.muted}>Target by country, region or all users.</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.flexaGreen} />
          </Pressable>)}

          <Text style={[styles.cardTitle, { marginTop: 8 }]}>Modules</Text>
          {modules.map((m) => (
            <Pressable
              key={m.slug}
              style={[styles.moduleRow, { backgroundColor: surface.card, borderColor: surface.border }]}
              onPress={() => router.push(m.href as any)}
            >
              <View style={[styles.moduleIcon, { backgroundColor: m.color }]}>
                <Feather name={m.icon} size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.moduleTitle, { color: surface.text }]}>{m.title}</Text>
                <Text style={styles.muted}>{m.desc}</Text>
              </View>
              <Feather name="chevron-right" size={18} color="#94A3B8" />
            </Pressable>
          ))}

          {traffic?.note ? <Text style={styles.note}>{traffic.note}</Text> : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { width: "100%", maxWidth: 820, alignSelf: "center", padding: 16, paddingBottom: 40, gap: 10 },
  pageTitle: { fontSize: 22, fontWeight: "900", color: "#0F172A" },
  pageSub: { color: "#64748B", marginTop: -4, marginBottom: 4 },
  contextBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 10,
  },
  rolePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.flexaGreen,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  rolePillText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  countryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  countryPillText: { fontWeight: "700", fontSize: 12, color: "#0F172A" },
  lockedCountry: { fontWeight: "700", fontSize: 12, color: "#64748B" },
  dateLabel: { marginLeft: "auto", fontSize: 12, color: "#64748B", fontWeight: "600" },
  countryMenu: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
  },
  countryItem: { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E2E8F0" },
  countryItemText: { fontWeight: "600", color: "#0F172A" },
  hint: { fontSize: 12, color: "#64748B", lineHeight: 18 },
  realBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#F1F5F9",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  realBadgeText: { fontSize: 10, fontWeight: "800", color: "#64748B", letterSpacing: 0.4 },
  periodRow: { flexDirection: "row", gap: 8 },
  periodChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  periodChipOn: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  periodText: { fontSize: 12, fontWeight: "800", color: "#0F172A" },
  periodTextOn: { color: "#fff" },
  center: { paddingVertical: 40, alignItems: "center" },
  heroCard: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 18,
    padding: 16,
    gap: 4,
    marginBottom: 4,
  },
  heroEyebrow: {
    color: "#D1FAE5",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  heroValue: { color: "#fff", fontSize: 34, fontWeight: "900", marginTop: 2 },
  heroHint: { color: "#A7F3D0", fontSize: 12, marginTop: 2 },
  heroOnlineRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 },
  heroOnline: { color: "#ECFDF5", fontSize: 13, fontWeight: "700" },
  errorBox: { backgroundColor: "#FEF2F2", padding: 12, borderRadius: 12 },
  errorText: { color: "#B91C1C" },
  retry: { color: colors.flexaGreen, fontWeight: "800", marginTop: 6 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  kpi: {
    flexBasis: 138, flexGrow: 1, flexShrink: 1,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  kpiLabel: { fontSize: 13, fontWeight: "700" },
  kpiValue: { fontSize: 24, fontWeight: "900", marginTop: 4 },
  kpiDelta: { marginTop: 6, fontSize: 11, fontWeight: "800", color: "#047857" },
  kpiIcon: {
    width: 32,
    height: 32,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
  },
  cardHead: { flexDirection: "row", gap: 8, marginBottom: 10 },
  cardTitle: { fontSize: 14, fontWeight: "900", color: "#0F172A" },
  muted: { fontSize: 11, color: "#64748B", marginTop: 2 },
  miniPill: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  miniPillText: { fontSize: 10, fontWeight: "700", color: "#64748B" },
  chartRow: { flexDirection: "row", alignItems: "flex-end", height: 120, gap: 4 },
  chartCol: { flex: 1, alignItems: "center", height: "100%" },
  chartBarTrack: { flex: 1, width: "100%", justifyContent: "flex-end" },
  chartBar: { width: "100%", backgroundColor: colors.flexaGreen, borderRadius: 4, minHeight: 4 },
  chartTick: { fontSize: 8, color: "#94A3B8", marginTop: 4 },
  statPills: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  statPill: {
    flexBasis: 138, flexGrow: 1, flexShrink: 1,
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 10,
  },
  statPillLabel: { fontSize: 12, fontWeight: "800", color: "#94A3B8" },
  statPillValue: { fontSize: 16, fontWeight: "900", color: "#0F172A", marginTop: 2 },
  breakRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
  breakLabel: { fontWeight: "700", color: "#0F172A" },
  breakTrack: { height: 10, borderRadius: 999, backgroundColor: "#E2E8F0", overflow: "hidden" },
  breakFill: { height: "100%", borderRadius: 999 },
  countryRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  pct: { width: 44, textAlign: "right", fontWeight: "800", fontSize: 12 },
  pushCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    borderRadius: 16,
    padding: 14,
  },
  pushIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  pushTitle: { fontWeight: "900", color: "#064E3B" },
  moduleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
  },
  moduleIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  moduleTitle: { fontWeight: "800", color: "#0F172A" },
  note: { fontSize: 10, color: "#94A3B8", lineHeight: 14, marginTop: 4 },
});
