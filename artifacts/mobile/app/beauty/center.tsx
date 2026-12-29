import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  beautyStatusLabel,
  fetchBeautyCenterAppointments,
  fetchBeautyCenterOverview,
  fetchMyBeautyBusinesses,
  formatBeautyMoney,
  patchBeautyAppointmentStatus,
  updateMyBeautyBusiness,
  type BeautyAppointment,
  type BeautyBusiness,
  type BeautyCenterStats,
} from "@/lib/beautyApi";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { ModuleReviewBanner } from "@/components/ModuleReviewBanner";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const TONE_BG = {
  emerald: { bg: "#ECFDF5", fg: "#065F46" },
  blue: { bg: "#EFF6FF", fg: "#1D4ED8" },
  amber: { bg: "#FFFBEB", fg: "#B45309" },
  violet: { bg: "#F5F3FF", fg: "#6D28D9" },
  rose: { bg: "#FFF1F2", fg: "#E11D48" },
  slate: { bg: "#F1F5F9", fg: "#475569" },
  orange: { bg: "#FFF7ED", fg: "#C2410C" },
} as const;

const LINKS: Array<{
  path: string;
  titleKey: string;
  bodyKey: string;
  fallbackTitle: string;
  fallbackBody: string;
  icon: keyof typeof Feather.glyphMap;
  tone: keyof typeof TONE_BG;
}> = [
  {
    path: "/beauty/center-services",
    titleKey: "beauty_myServices",
    bodyKey: "beauty_addServiceHint",
    fallbackTitle: "My Services / Add Service",
    fallbackBody: "Manage services and pricing",
    icon: "scissors",
    tone: "rose",
  },
  {
    path: "/beauty/center-add-model",
    titleKey: "beauty_myModels",
    bodyKey: "beauty_addModelHint",
    fallbackTitle: "My Models / Add Model",
    fallbackBody: "Add models and look photos",
    icon: "image",
    tone: "violet",
  },
  {
    path: "/beauty/center-staff",
    titleKey: "beauty_professionals",
    bodyKey: "beauty_staffManage",
    fallbackTitle: "My Team / Professionals",
    fallbackBody: "Manage staff and schedules",
    icon: "users",
    tone: "blue",
  },
  {
    path: "/beauty/center-portfolio",
    titleKey: "beauty_portfolio",
    bodyKey: "beauty_portfolioManage",
    fallbackTitle: "Portfolio",
    fallbackBody: "Showcase your best work",
    icon: "camera",
    tone: "blue",
  },
  {
    path: "/beauty/center-revenue",
    titleKey: "beauty_revenue",
    bodyKey: "beauty_revenueManage",
    fallbackTitle: "Revenue",
    fallbackBody: "Track earnings and payouts",
    icon: "dollar-sign",
    tone: "emerald",
  },
  {
    path: "/beauty/center-reviews",
    titleKey: "beauty_reviews",
    bodyKey: "beauty_reviewsManage",
    fallbackTitle: "Reviews",
    fallbackBody: "Read and reply to reviews",
    icon: "star",
    tone: "amber",
  },
  {
    path: "/beauty/center-settings",
    titleKey: "beauty_myBusiness",
    bodyKey: "beauty_settingsSubtitle",
    fallbackTitle: "My Business / Availability",
    fallbackBody: "Profile, hours, and visibility",
    icon: "settings",
    tone: "slate",
  },
  {
    path: "/beauty/center-calendar",
    titleKey: "beauty_appointments",
    bodyKey: "beauty_calendarSubtitle",
    fallbackTitle: "Appointments",
    fallbackBody: "Calendar and bookings",
    icon: "calendar",
    tone: "orange",
  },
];

export default function BeautyCenterScreen() {
  const tr = useScreenText();
  const { t, tx } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [mine, setMine] = useState<BeautyBusiness[]>([]);
  const [stats, setStats] = useState<BeautyCenterStats | null>(null);
  const [appointments, setAppointments] = useState<BeautyAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const active = mine.find((b) => (bidParam ? b.id === bidParam : true)) ?? mine[0];

  const load = useCallback(async () => {
    setMsg(null);
    try {
      const list = await fetchMyBeautyBusinesses({ token });
      setMine(list);
      const current = list.find((b) => (bidParam ? b.id === bidParam : true)) ?? list[0];
      if (current) {
        const [overview, appts] = await Promise.all([
          fetchBeautyCenterOverview(current.id, { token }),
          fetchBeautyCenterAppointments(current.id, { token }, { limit: 8 }),
        ]);
        setStats(overview.stats);
        setAppointments(appts);
      } else {
        setStats(null);
        setAppointments([]);
      }
    } catch (e: any) {
      setMsg(e?.message || t("beauty_loadError"));
    }
  }, [token, bidParam, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function toggleClosed() {
    if (!active || !token) return;
    try {
      const updated = await updateMyBeautyBusiness(
        active.id,
        { temporarilyClosed: !active.temporarilyClosed },
        { token },
      );
      setMine((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
    } catch (e: any) {
      setMsg(e?.message || t("beauty_loadError"));
    }
  }

  async function submitForReview() {
    if (!active || !token) return;
    try {
      const updated = await updateMyBeautyBusiness(active.id, { submit: true }, { token });
      setMine((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
      setMsg(t("beauty_submitted"));
    } catch (e: any) {
      setMsg(e?.message || t("beauty_submitFailed"));
    }
  }

  async function setApptStatus(id: number, status: string) {
    if (!token) return;
    try {
      const updated = await patchBeautyAppointmentStatus(id, status, { token });
      setAppointments((prev) => prev.map((a) => (a.id === id ? updated : a)));
      if (active) {
        const overview = await fetchBeautyCenterOverview(active.id, { token });
        setStats(overview.stats);
      }
    } catch (e: any) {
      setMsg(e?.message || t("beauty_loadError"));
    }
  }

  const statTiles = active
    ? [
        { label: t("beauty_today"), value: String(stats?.todayAppointments ?? 0) },
        { label: t("beauty_pending"), value: String(stats?.pendingConfirmation ?? 0) },
        {
          label: t("beauty_revenue"),
          value: formatBeautyMoney(stats?.revenue ?? 0, active.currency || "USD"),
        },
        {
          label: t("beauty_completed") || "Completed",
          value: String(stats?.completedAllTime ?? 0),
        },
      ]
    : [];

  return (
    <BeautyShell title={t("beauty_centerTitle")} subtitle={t("beauty_centerSubtitle")} scroll={false}>
      <ScrollView
        style={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={styles.scrollContent}
      >
        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : mine.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.text}>
              {tx(
                "beauty_noBusiness",
                "Create your beauty business profile to start offering services.",
              )}
            </Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.push("/beauty/onboarding" as any)} testID="beauty-create-business">
              <Text style={styles.primaryBtnText}>
                {tx("beauty_createBusinessProfile", "Create Business Profile")}
              </Text>
            </Pressable>
          </View>
        ) : !active ? (
          <Text style={styles.text}>{t("beauty_notFound")}</Text>
        ) : (
          <>
            {mine.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {mine.map((b) => {
                  const selected = b.id === active.id;
                  return (
                    <Pressable
                      testID="auto-center-7555218a"
                      key={b.id}
                      style={[styles.chip, selected && styles.chipActive, { marginRight: 8 }]}
                      onPress={() => router.setParams({ businessId: String(b.id) } as any)}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextActive]}>{b.name}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <LinearGradient
              colors={[FOREST, FOREST_DARK]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <Text style={styles.heroEyebrow}>{t("beauty_centerTitle")}</Text>
              <Text style={styles.heroTitle}>{active.name}</Text>
              <Text style={styles.heroSub}>
                {beautyStatusLabel(active.status)}
                {active.temporarilyClosed ? ` · ${t("beauty_closed")}` : ""}
              </Text>
            </LinearGradient>

            <ModuleReviewBanner
              status={active.status}
              reviewStatus={(active as any).reviewStatus}
              autoApproveAt={(active as any).autoApproveAt}
              rejectionReason={(active as any).rejectionReason}
              testID="beauty-center-review-banner"
            />

            <View style={styles.surface}>
              <View style={styles.card}>
                <View style={styles.quickActions}>
                  <Pressable
                    testID="beauty-add-model"
                    style={styles.quickBtn}
                    onPress={() =>
                      router.push({
                        pathname: "/beauty/center-add-model",
                        params: { businessId: String(active.id) },
                      } as any)
                    }
                  >
                    <Feather name="plus" size={16} color={T.white} />
                    <Text style={styles.quickBtnText}>{t("beauty_addModel") || "Add Model"}</Text>
                  </Pressable>
                  <Pressable
                    testID="beauty-add-service"
                    style={styles.quickBtn}
                    onPress={() =>
                      router.push({
                        pathname: "/beauty/center-services",
                        params: { businessId: String(active.id) },
                      } as any)
                    }
                  >
                    <Feather name="scissors" size={16} color={T.white} />
                    <Text style={styles.quickBtnText}>{t("beauty_addService") || "Add Service"}</Text>
                  </Pressable>
                  <Pressable
                    testID="beauty-add-pro"
                    style={styles.quickBtn}
                    onPress={() =>
                      router.push({
                        pathname: "/beauty/center-staff",
                        params: { businessId: String(active.id) },
                      } as any)
                    }
                  >
                    <Feather name="user-plus" size={16} color={T.white} />
                    <Text style={styles.quickBtnText}>{t("beauty_addProfessional") || "Add Professional"}</Text>
                  </Pressable>
                </View>
                <View style={styles.actions}>
                  <Pressable testID="auto-center-3aa0ca6c" style={styles.outlineBtn} onPress={() => void toggleClosed()}>
                    <Text style={styles.outlineBtnText}>
                      {active.temporarilyClosed ? t("beauty_markOpen") : t("beauty_markClosed")}
                    </Text>
                  </Pressable>
                  {["draft", "additional_info_required", "rejected"].includes(active.status) ? (
                    <Pressable testID="auto-center-4bc74b77" style={styles.btn} onPress={() => void submitForReview()}>
                      <Text style={styles.btnText}>{t("beauty_submitReview")}</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    testID="beauty-customer-preview"
                    style={styles.outlineBtn}
                    onPress={() => router.push(`/beauty/${active.id}` as any)}
                  >
                    <Text style={styles.outlineBtnText}>{t("beauty_customerPreview") || "Customer preview"}</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.statsGrid}>
                {statTiles.map((s) => (
                  <View key={s.label} style={styles.statTile}>
                    <Text style={styles.statVal} numberOfLines={1}>
                      {s.value}
                    </Text>
                    <Text style={styles.statLabel}>{s.label}</Text>
                  </View>
                ))}
              </View>

              <Text style={styles.sectionLabel}>{t("beauty_myBusiness") || "My Business"}</Text>
              <View style={styles.linkList}>
                {LINKS.map((link, idx) => {
                  const tone = TONE_BG[link.tone];
                  return (
                    <Pressable
                      testID="auto-center-38bc16d4"
                      key={link.path}
                      style={[styles.linkRow, idx === LINKS.length - 1 && styles.linkRowLast]}
                      onPress={() =>
                        router.push({ pathname: link.path, params: { businessId: String(active.id) } } as any)
                      }
                    >
                      <View style={[styles.iconTile, { backgroundColor: tone.bg }]}>
                        <Feather name={link.icon} size={17} color={tone.fg} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.linkTitle}>{tx(link.titleKey, link.fallbackTitle)}</Text>
                        <Text style={styles.linkBody} numberOfLines={1}>
                          {tx(link.bodyKey, link.fallbackBody)}
                        </Text>
                      </View>
                      <Feather name="chevron-right" size={18} color="#94A3B8" />
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.section}>{t("beauty_recentAppointments")}</Text>
              {appointments.length === 0 ? (
                <Text style={styles.muted}>{t("beauty_noAppointments")}</Text>
              ) : (
                appointments.map((a) => (
                  <View key={a.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.title}>#{a.id}</Text>
                      <Text style={styles.badge}>{beautyStatusLabel(a.status)}</Text>
                    </View>
                    <Text style={styles.muted}>
                      {a.serviceNameSnapshot || tr("Service")} · {new Date(a.startsAt).toLocaleString()}
                    </Text>
                    {a.status === "pending_confirmation" ? (
                      <View style={styles.actions}>
                        <Pressable testID="auto-center-ff538fae" style={styles.btn} onPress={() => void setApptStatus(a.id, "confirmed")}>
                          <Text style={styles.btnText}>{t("beauty_confirm")}</Text>
                        </Pressable>
                        <Pressable
                          testID="auto-center-c8ccd2bd"
                          style={styles.outlineBtn}
                          onPress={() => void setApptStatus(a.id, "cancelled_by_business")}
                        >
                          <Text style={styles.outlineBtnText}>{t("beauty_cancel")}</Text>
                        </Pressable>
                      </View>
                    ) : null}
                    {a.status === "confirmed" ? (
                      <Pressable testID="auto-center-ede140cb" style={styles.outlineBtn} onPress={() => void setApptStatus(a.id, "checked_in")}>
                        <Text style={styles.outlineBtnText}>{t("beauty_checkIn")}</Text>
                      </Pressable>
                    ) : null}
                    {["checked_in", "in_progress"].includes(a.status) ? (
                      <Pressable testID="auto-center-0cb57d9d" style={styles.btn} onPress={() => void setApptStatus(a.id, "completed")}>
                        <Text style={styles.btnText}>{t("beauty_complete")}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ))
              )}

              {msg ? <Text style={styles.msg}>{msg}</Text> : null}
            </View>
          </>
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 28 },
  text: { fontWeight: "700", color: T.ink },
  surface: { paddingHorizontal: 0, gap: 4 },
  emptyCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    gap: 12,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  hero: {
    marginHorizontal: -4,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  heroSub: { fontSize: 13, color: MINT, marginTop: 6, fontWeight: "600" },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  quickActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
  quickBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: FOREST,
    paddingHorizontal: 12,
    paddingVertical: 11,
    minHeight: 44,
    borderRadius: 12,
  },
  quickBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  btn: {
    backgroundColor: FOREST,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignSelf: "flex-start",
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  outlineBtn: {
    backgroundColor: T.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignSelf: "flex-start",
  },
  outlineBtnText: { color: T.ink, fontWeight: "800", fontSize: 13 },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  statVal: { fontWeight: "900", color: FOREST_DARK, fontSize: 16 },
  statLabel: { color: "#64748B", fontSize: 10, marginTop: 4, fontWeight: "700", textAlign: "center" },
  sectionLabel: {
    marginTop: 8,
    marginBottom: 6,
    marginLeft: 4,
    fontWeight: "800",
    fontSize: 11,
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  linkList: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    marginBottom: 8,
  },
  linkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  linkRowLast: { borderBottomWidth: 0 },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  linkTitle: { fontWeight: "800", color: T.ink, fontSize: 14 },
  linkBody: { color: T.muted, fontSize: 11, marginTop: 2 },
  section: { marginTop: 12, marginBottom: 8, fontWeight: "800", fontSize: 16, color: T.ink },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  badge: {
    color: T.accent,
    fontWeight: "700",
    fontSize: 11,
    textTransform: "capitalize",
    backgroundColor: "rgba(139,69,87,0.1)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  chipRow: { marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  chipActive: { backgroundColor: FOREST, borderColor: FOREST },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  msg: { color: T.accent, marginTop: 10, fontWeight: "700" },
});