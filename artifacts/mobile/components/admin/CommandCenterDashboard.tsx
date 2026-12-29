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
import { COMMAND_MODULES, MORE_MODULES, moduleVisible, adminPathAllowed } from "@/lib/adminModules";
import { adminSurface } from "@/lib/adminTheme";
import { useMusicEnabled } from "@/lib/musicFeature";
import { useTheme } from "@/context/ThemeContext";
import { Heading, Summary, TileIcon, ControlSheet, useControlUI } from "./ControlUI";
import { COUNTRY_FLAGS } from "@/lib/countries";

import { fetchAdminOnlineCount } from "@/lib/adminApi";
import { apiRequest, formatWhen } from "@/lib/request";
import { cappedCount } from "@/lib/adminRows";
import { useScreenText } from "@/hooks/useScreenText";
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
  daily?: {date:string;gmv:number}[];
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
  if (previous <= 0) return null;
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
  const tr = useScreenText();
  const tones = {
    green: { bg: "#ECFDF5", border: "#A7F3D0", fg: "#064E3B", iconBg: "#059669" },
    blue: { bg: "#F0F9FF", border: "#BAE6FD", fg: "#0C4A6E", iconBg: "#0284C7" },
    orange: { bg: "#FFF7ED", border: "#FED7AA", fg: "#7C2D12", iconBg: "#F97316" },
    purple: { bg: "#F5F3FF", border: "#DDD6FE", fg: "#4C1D95", iconBg: "#7C3AED" },
  }[tone];
  const display = unavailable ? tr("Unavailable") : value;
  const tileBg = isDark ? "#111827" : "#fff";
  const tileBorder = isDark ? "#1F2937" : "#DCE3E4";
  const tileFg = isDark ? "#F8FAFC" : tones.fg;
  const Inner = (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={[styles.kpiLabel, { flex: 1 }, { color: isDark ? "#CBD5E1" : tones.fg }]}>{tr(label)}</Text>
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
  const tr = useScreenText();
  const surface=useControlUI();
  const max = Math.max(1, ...series.map((s) => s.visits));
  if (!series.length) {
    return <Text style={[styles.muted,{color:surface.muted}]}>{tr("No visitor series for this period.")}</Text>;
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

function Trend({points}:{points:number[]}) {
  if(points.length<2 || points.some(n=>!Number.isFinite(n)))return null;
  const low=Math.min(...points);
  const range=Math.max(...points)-low;
  const y=points.map(v=>range?37-34*(v-low)/range:20);
  const step=96/(points.length-1);
  return <View style={{width:100,height:60}} accessibilityElementsHidden>
    {y.slice(1).map((next,i)=>{
      const dy=next-y[i],w=Math.hypot(step,dy);
      return <View key={i} style={{position:"absolute",backgroundColor:"#93F5BC",height:2.5,borderRadius:2,
        left:step*(i+0.5)-w/2,top:y[i]+dy/2,width:w+1,transform:[{rotate:Math.atan2(dy,step)+"rad"}]}}/>;
    })}
    <View style={{position:"absolute",backgroundColor:"#93F5BC",height:8,width:8,borderRadius:4,right:0,top:y[y.length-1]-3}}/>
  </View>;
}

export function CommandCenterDashboard() {
  const {effectiveCountry,period}=useAdminControl();
  return <Overview key={JSON.stringify([effectiveCountry,period])}/>;
}

function Overview() {
  const router = useRouter();
  const { token } = useAuth();
  const {
    role,
    roleLabel,
    isSuperAdmin,
    can,
    effectiveCountry,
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
  const [periodOpen,setPeriodOpen]=useState(false);
  const ui=useControlUI();
  const tr = useScreenText();
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<number | null>(null);
  const [deliveryCount, setDeliveryCount] = useState<string | null>(null);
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
                setDeliveryCount(Array.isArray(rows) ? cappedCount(rows.length, 100) : null);
              })
              .catch(() => setDeliveryCount(null)),
          );
          tasks.push(
            apiRequest<any>("/support/threads?all=1", { token })
              .then((res) => setSupportCount(Array.isArray(res) ? res.filter((row: any) => row.status !== "closed").length : null))
              .catch(() => setSupportCount(null)),
          );
        }
        if (!isModerator) {
          tasks.push(
            apiRequest<any>("/admin/appeals", { token })
              .then((res) => {
                const rows = Array.isArray(res) ? res : res?.appeals ?? [];
                setAppealCount(Array.isArray(rows) ? rows.filter((row: any) => row.status === "pending").length : null);
              })
              .catch(() => setAppealCount(null)),
          );
        }
        await Promise.all(tasks);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load. Try again."));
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

  const open=(href:string)=>router.push(href as any);
  const allowed=(slug:string)=>MORE_MODULES.find(m=>m.slug===slug && adminPathAllowed(m.href,role,can) && (m.slug!=="music" || musicOn));
  const shortcuts=["users","deliveries","support","security","moderation","live-support","listings","appeals"]
    .flatMap(k=>allowed(k)??[]).slice(0,4);
  const queue = [
    {slug:"moderation",label:"listings",count:stats?.pendingListings,icon:"tag"},
    {slug:"reports",label:"reports",count:stats?.pendingReports,icon:"flag"},
    {slug:"flagged",label:"flagged",count:stats?.flaggedUsers,icon:"shield"},
  ].filter(item=>allowed(item.slug));
  const all=<Pressable accessibilityRole="button" style={styles.all} onPress={()=>open("/admin/more")}>
    <Text style={{color:ui.green,fontWeight:"700",fontSize:15}}>{ui.tr("seeAll")}</Text><Feather name="chevron-right" color={ui.green} size={16}/>
  </Pressable>;
  const panel={backgroundColor:surface.card,borderColor:surface.border};
  const statsGlobal=isSuperAdmin && !effectiveCountry && revenue?.summary?.totalRevenue!=null;
  const sales=(revenue?.daily??[]).slice(0,12).reverse();
  const chart=statsGlobal && sales.length>1?<View>
    <Trend points={sales.map(row=>Number(row.gmv))}/>
    <Text style={{color:"#D6F5E4",fontSize:11}}>{ui.tr("sales")} · {sales[0].date.slice(5)} – {sales[sales.length-1].date.slice(5)}</Text>
  </View>:null;
  if(role==="support")return <ScrollView contentContainerStyle={styles.pad}>
    <Heading title={ui.tr("support")}/>
    {shortcuts.map(m=><Pressable key={m.slug} accessibilityRole="button" style={[styles.moduleRow,panel]} onPress={()=>open(m.href)}>
      <TileIcon name={m.icon}/><Text style={[styles.moduleTitle,{flex:1,color:ui.text}]}>{ui.tr(m.slug,m.title)}</Text>
      <Feather name="chevron-right" size={18} color={ui.green}/>
    </Pressable>)}
  </ScrollView>;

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
      <Heading title={ui.tr("overview")} action={<Pressable style={styles.all} accessibilityRole="button" onPress={()=>setPeriodOpen(true)}>
        <Text style={{fontSize:15,fontWeight:"600",color:ui.text}}>{ui.tr(period)}</Text>
        <Feather name="calendar" color={ui.text} size={18}/>
      </Pressable>}/>
      {periodOpen && <ControlSheet title={ui.tr("overview")} compact close={()=>setPeriodOpen(false)}>
        {(["today","7d","30d","year"] as PeriodKey[]).map(id=><Pressable key={id} style={styles.queue} accessibilityRole="button"
          accessibilityState={{selected:id===period}} onPress={()=>{setPeriodOpen(false);setPeriod(id);}}>
          <Text style={[styles.moduleTitle,{color:id===period?ui.green:ui.text,flex:1}]}>{ui.tr(id)}</Text>
          {id===period&&<Feather name="check" size={18} color={ui.green}/>}
        </Pressable>)}
      </ControlSheet>}
      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={() => void load()}>
            <Text style={styles.retry}>{tr("Retry")}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Summary label={ui.tr(isModerator?"listings":statsGlobal?"revenue":"accounts")}
            value={isModerator?fmtInt(stats?.activeListings):statsGlobal?fmtMoney(revenue?.summary?.totalRevenue):fmtInt(registeredUsers)}
            caption={statsGlobal?ui.tr(period):roleLabel} extra={chart}
            left={isModerator?[ui.tr("pending"),fmtInt(stats?.pendingListings)]:[ui.tr("orders"),fmtInt(statsGlobal?revenue?.summary?.orderCount:stats?.totalOrders)]}
            right={isModerator?[ui.tr("reports"),fmtInt(stats?.pendingReports)]:summary?[ui.tr("visitors"),fmtInt(summary.rangeUniqueVisitors)]:[ui.tr("listings"),fmtInt(stats?.activeListings)]}/>
          {!!queue.length && <View>
            <Heading section title={ui.tr("review")} action={all}/>
            <View style={[styles.group,panel]}>
              {queue.map((q,i)=><Pressable key={q.slug} accessibilityRole="button" onPress={()=>open(allowed(q.slug)!.href)}
                style={({pressed})=>[styles.queue,{borderColor:ui.border,borderTopWidth:i?StyleSheet.hairlineWidth:0},pressed&&{backgroundColor:ui.mint}]}>
                <TileIcon name={q.icon as "flag"|"tag"|"shield"} amber={i===1}/>
                <Text style={{color:ui.text,fontSize:16,flex:1,fontWeight:"700"}}>{ui.tr(q.label)}</Text>
                <Text style={{color:i===1?ui.amber:ui.green,fontSize:20,fontWeight:"800"}}>{fmtInt(q.count)}</Text>
                <Feather name="chevron-right" size={18} color={ui.muted}/>
              </Pressable>)}
            </View>
          </View>}
          {!!shortcuts.length && <View>
            <Heading section title={ui.tr("shortcuts")} action={all}/>
            <View style={[styles.group,panel,{flexDirection:"row"}]}>
              {shortcuts.map(m=><Pressable key={m.slug} accessibilityRole="button" style={styles.shortcut} onPress={()=>open(m.href)}>
                <TileIcon name={m.icon}/><Text style={{color:ui.text,fontSize:13,fontWeight:"600",textAlign:"center"}}>{ui.tr(m.slug,m.title)}</Text>
              </Pressable>)}
            </View>
          </View>}
          <Heading section title={ui.tr("metrics")}/>
          {adminPathAllowed("/admin/users",role,can) && <Pressable testID="admin-global-registered-users-card" accessibilityRole="button"
            style={[styles.group,panel,styles.queue]} onPress={()=>open("/admin/users")}>
            <TileIcon name="users"/>
            <Text style={{flex:1,fontWeight:"700",color:ui.text}}>{ui.tr("accounts")}</Text>
            <Text testID="admin-global-registered-users-value" style={{fontWeight:"800",fontSize:20,color:ui.green}}>{fmtInt(registeredUsers)}</Text>
            <Feather name="chevron-right" size={18} color={ui.muted}/>
          </Pressable>}
          {adminPathAllowed("/admin/users", role, can) && !!stats?.usersByCountry?.length && <View testID="admin-users-by-country" style={[styles.card,panel]}>
            <Heading section title={ui.tr("accountsByCountry")}/>
            {stats.usersByCountry.map((row: { country: string; count: number; percent: number }) => <View key={row.country} style={{paddingVertical: 7, gap: 4}}>
              <View style={{flexDirection:"row",justifyContent:"space-between",gap:8}}>
                <Text style={{color:ui.text,flex:1,fontWeight:"600"}}>{row.country}</Text>
                <Text style={{color:ui.muted}}>{fmtInt(row.count)} · {row.percent}%</Text>
              </View>
              <View style={{height:6,borderRadius:4,backgroundColor:ui.chip,overflow:"hidden"}}>
                <View style={{height:6,backgroundColor:ui.green,width:`${Math.max(0,Math.min(100,row.percent))}%`}}/>
              </View>
            </View>)}
          </View>}
          <View style={styles.kpiGrid}>
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label={tr("USERS")}
              value={fmtInt(registeredUsers)}
              unavailable={statsUnavailable}
              tone="green"
              icon="users"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/activity", role, can) && (<KpiTile
              label={tr("ONLINE NOW")}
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
              label={tr("ACTIVE 30D")}
              value={fmtInt(stats?.activeUsers)}
              unavailable={statsUnavailable}
              tone="green"
              icon="activity"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label={tr("NEW THIS WEEK")}
              value={fmtInt(stats?.newRegistrationsThisWeek)}
              unavailable={statsUnavailable}
              tone="blue"
              icon="trending-up"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label={tr("NEW THIS MONTH")}
              value={fmtInt(stats?.newRegistrationsThisMonth)}
              unavailable={statsUnavailable}
              tone="purple"
              icon="bar-chart-2"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label={tr("NEW TODAY")}
              value={fmtInt(stats?.newRegistrationsToday)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="user"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/users", role, can) && (<KpiTile
              label={tr("SELLERS")}
              value={fmtInt(stats?.registeredSellers)}
              unavailable={statsUnavailable}
              tone="green"
              icon="shopping-bag"
              onPress={() => router.push("/admin/users" as any)}
            />)}
            {adminPathAllowed("/admin/listings", role, can) && (<KpiTile
              label={tr("LISTINGS")}
              value={fmtInt(stats?.activeListings ?? stats?.totalListings)}
              unavailable={statsUnavailable}
              tone="blue"
              icon="package"
              onPress={() => router.push("/admin/listings" as any)}
            />)}
            {adminPathAllowed("/admin/signalements", role, can) && (<KpiTile
              label={tr("PENDING LISTINGS")}
              value={fmtInt(stats?.pendingListings)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="flag"
              onPress={() => router.push("/admin/signalements" as any)}
            />)}
            {adminPathAllowed("/admin/orders", role, can) && (<KpiTile
              label={tr("ORDERS")}
              value={fmtInt(stats?.totalOrders)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="box"
              onPress={() => router.push("/admin/orders" as any)}
            />)}
            {adminPathAllowed("/admin/deliveries", role, can) && (<KpiTile
              label={tr("RECENT DELIVERIES")}
              value={deliveryCount ?? "—"}
              unavailable={deliveryCount == null}
              tone="blue"
              icon="truck"
              onPress={() => router.push("/admin/deliveries" as any)}
            />)}
            {adminPathAllowed("/admin/boosts", role, can) && (<KpiTile
              label={tr("BOOSTS")}
              value={fmtInt(stats?.activeAdvertisements ?? stats?.boostedListings)}
              unavailable={statsUnavailable}
              tone="purple"
              icon="zap"
              onPress={() => router.push("/admin/boosts" as any)}
            />)}
            {adminPathAllowed("/admin/promo-videos", role, can) && (<KpiTile
              label={tr("FEATURED")}
              value={fmtInt(stats?.featuredListings)}
              unavailable={statsUnavailable}
              tone="purple"
              icon="star"
              onPress={() => router.push("/admin/listings" as any)}
            />)}
            {adminPathAllowed("/admin/vip-subscriptions", role, can) && (<KpiTile
              label={tr("SUBSCRIPTIONS")}
              value={fmtInt(stats?.activeSubscriptions)}
              unavailable={statsUnavailable}
              tone="green"
              icon="star"
              onPress={() => router.push("/admin/vip-subscriptions" as any)}
            />)}
            {adminPathAllowed("/admin/support", role, can) && (<KpiTile
              label={tr("OPEN SUPPORT TICKETS")}
              value={fmtInt(supportCount)}
              unavailable={supportCount == null}
              tone="blue"
              icon="headphones"
              onPress={() => router.push("/admin/support" as any)}
            />)}
            {adminPathAllowed("/admin/appeals", role, can) && (<KpiTile
              label={tr("PENDING APPEALS")}
              value={fmtInt(appealCount)}
              unavailable={appealCount == null}
              tone="orange"
              icon="alert-circle"
              onPress={() => router.push("/admin/appeals" as any)}
            />)}
            {adminPathAllowed("/admin/flagged", role, can) && (<KpiTile
              label={tr("ACCOUNTS TO REVIEW")}
              value={fmtInt(stats?.criticalSecurityAlerts ?? stats?.flaggedUsers)}
              unavailable={statsUnavailable}
              tone="orange"
              icon="shield"
              onPress={() => router.push("/admin/flagged" as any)}
            />)}
            {adminPathAllowed("/admin/analytics", role, can) && (<KpiTile
              label={tr("VISITORS")}
              value={fmtInt(visitors)}
              delta={period === "today" ? pctDelta(Number(visitors), Number(visitorsPrev)) : null}
              unavailable={trafficRestricted || (!traffic && !isModerator)}
              tone="green"
              icon="globe"
              onPress={() => router.push("/admin/analytics" as any)}
            />)}
            {isSuperAdmin && (<KpiTile
              label={ui.tr("revenue")+" · "+ui.tr("global")}
              value={isSuperAdmin ? fmtMoney(revenue?.summary?.totalRevenue) : "—"}
              unavailable={!revenue}
              tone="purple"
              icon="dollar-sign"
              onPress={() => router.push("/admin/payments" as any)}
            />)}
          </View>

          {!isModerator && trafficRestricted && <Text style={[styles.muted,{color:surface.muted}]}>{tr("Traffic statistics are not available for this country view.")}</Text>}
          {syncedAt ? (
            <Text style={[styles.muted,{color:surface.muted}]}>
              {tr("Updated {0} · pull down to refresh", formatWhen(syncedAt))}
            </Text>
          ) : null}

          {!isModerator && !trafficRestricted ? (
            <View style={[styles.card,panel]}>
              <View style={styles.cardHead}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle,{color:ui.text}]}>{tr("Visitors Overview")}</Text>
                  <Text style={[styles.muted,{color:surface.muted}]}>
                    {tr("Unique visitors (guests + registered). Refreshes are not new uniques.")}
                  </Text>
                </View>
                <View style={styles.miniPill}>
                  <Text style={styles.miniPillText}>
                    {ui.tr(period)}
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
                    <Text style={styles.statPillLabel}>{tr(String(label))}</Text>
                    <Text style={styles.statPillValue}>{fmtInt(value as number)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {!isModerator && !trafficRestricted ? (
            <View style={[styles.card,panel]}>
              <Text style={[styles.cardTitle,{color:ui.text}]}>{tr("Traffic Breakdown")}</Text>
              {[
                ["Guests", guests, guestPct, "#6EE7B7"],
                ["Registered", registered, regPct, colors.flexaGreen],
              ].map(([label, count, pct, bar]) => (
                <View key={String(label)} style={{ marginTop: 10 }}>
                  <View style={styles.breakRow}>
                    <Text style={[styles.breakLabel,{color:ui.text}]}>{tr(label as string)}</Text>
                    <Text style={[styles.muted,{color:surface.muted}]}>
                      {fmtInt(count as number)}{" "}
                      <Text style={{ fontWeight: "800", color: ui.text }}>({pct as number}%)</Text>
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
            <View style={[styles.card,panel]}>
              <Text style={[styles.cardTitle,{color:ui.text}]}>{tr("Top Countries (Visitors)")}</Text>
              {countries.length === 0 ? (
                <Text style={[styles.muted,{color:surface.muted}]}>
                  {tr("Country distribution appears as visitor beacons collect geo signals.")}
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
                      <Text style={[styles.breakLabel, { flex: 1,color:ui.text }]}>
                        {c.country}
                        {c.iso ? ` (${c.iso})` : ""}
                      </Text>
                      <Text style={[styles.muted,{color:surface.muted}]}>{fmtInt(c.visitors)}</Text>
                      <Text style={styles.pct}>{pct}%</Text>
                    </View>
                  );
                })
              )}
            </View>
          ) : null}

          {adminPathAllowed("/admin/push-notifications", role, can) && (<Pressable
            style={[styles.pushCta,panel]}
            onPress={() => router.push("/admin/push-notifications")}
          >
            <View style={styles.pushIcon}>
              <Feather name="send" size={18} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.pushTitle,{color:ui.green}]}>{tr("Send Push Notification")}</Text>
              <Text style={[styles.muted,{color:surface.muted}]}>{tr("Target by country, region or all users.")}</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.flexaGreen} />
          </Pressable>)}

          <Text style={[styles.cardTitle, { color:ui.text,marginTop: 8 }]}>{ui.tr("modules")}</Text>
          {modules.map((m) => (
            <Pressable
              key={m.slug}
              style={[styles.moduleRow, { backgroundColor: surface.card, borderColor: surface.border }]}
              onPress={() => router.push(m.href as any)}
            >
              <TileIcon name={m.icon}/>
              <View style={{ flex: 1 }}>
                <Text style={[styles.moduleTitle, { color: surface.text }]}>{ui.tr(m.slug,m.title)}</Text>
              </View>
              <Feather name="chevron-right" size={18} color="#94A3B8" />
            </Pressable>
          ))}

        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pad: { width: "100%", maxWidth: 820, alignSelf: "center", padding: 16, paddingBottom: 40, gap: 10 },
  all:{minHeight:44,flexDirection:"row",alignItems:"center",gap:6},
  group:{borderWidth:1,borderRadius:15,overflow:"hidden"},
  queue:{flexDirection:"row",alignItems:"center",gap:12,paddingHorizontal:12,paddingVertical:9,minHeight:53},
  shortcut:{flex:1,alignItems:"center",gap:7,paddingHorizontal:2,paddingVertical:14},
  center:{padding:32,alignItems:"center"},
  errorBox:{padding:16,backgroundColor:"#FEF2F2",borderRadius:14},
  errorText:{color:"#991B1B"},
  retry:{fontWeight:"700",color:colors.flexaGreen,paddingVertical:12},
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
