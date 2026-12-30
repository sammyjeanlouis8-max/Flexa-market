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
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  servicesStatusLabel,
  fetchServicesCenterBookings,
  fetchServicesCenterOverview,
  fetchMyServicesBusinesses,
  formatServicesMoney,
  patchServicesBookingStatus,
  updateMyServicesBusiness,
  type ServicesBooking,
  type ServicesBusiness,
  type ServicesCenterStats,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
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
  icon: keyof typeof Feather.glyphMap;
  tone: keyof typeof TONE_BG;
}> = [
  {
    path: "/services/center-services",
    titleKey: "services_services",
    bodyKey: "services_servicesManage",
    fallbackTitle: "Services",
    icon: "tool",
    tone: "emerald",
  },
  {
    path: "/services/center-staff",
    titleKey: "services_staff",
    bodyKey: "services_staffManage",
    fallbackTitle: "Staff",
    icon: "users",
    tone: "violet",
  },
  {
    path: "/services/center-portfolio",
    titleKey: "services_portfolio",
    bodyKey: "services_portfolioManage",
    fallbackTitle: "Portfolio",
    icon: "image",
    tone: "blue",
  },
  {
    path: "/services/center-calendar",
    titleKey: "services_calendar",
    bodyKey: "services_calendarSubtitle",
    fallbackTitle: "Calendar",
    icon: "calendar",
    tone: "orange",
  },
  {
    path: "/services/center-revenue",
    titleKey: "services_revenue",
    bodyKey: "services_revenueManage",
    fallbackTitle: "Revenue",
    icon: "dollar-sign",
    tone: "emerald",
  },
  {
    path: "/services/center-quotes",
    titleKey: "services_quotes",
    bodyKey: "services_quotesManage",
    fallbackTitle: "Quotes",
    icon: "file-text",
    tone: "amber",
  },
  {
    path: "/services/center-reviews",
    titleKey: "services_reviews",
    bodyKey: "services_reviewsManage",
    fallbackTitle: "Reviews",
    icon: "star",
    tone: "amber",
  },
  {
    path: "/services/center-settings",
    titleKey: "services_settings",
    bodyKey: "services_settingsManage",
    fallbackTitle: "Settings",
    icon: "settings",
    tone: "slate",
  },
];

export default function ServicesCenterScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [mine, setMine] = useState<ServicesBusiness[]>([]);
  const [stats, setStats] = useState<ServicesCenterStats | null>(null);
  const [bookings, setBookings] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const active = mine.find((b) => (bidParam ? b.id === bidParam : true)) ?? mine[0];

  const load = useCallback(async () => {
    setMsg(null);
    try {
      const list = await fetchMyServicesBusinesses({ token });
      setMine(list);
      const current = list.find((b) => (bidParam ? b.id === bidParam : true)) ?? list[0];
      if (current) {
        const [overview, appts] = await Promise.all([
          fetchServicesCenterOverview(current.id, { token }),
          fetchServicesCenterBookings(current.id, { token }, { limit: 8 }),
        ]);
        setStats(overview.stats);
        setBookings(appts);
      } else {
        setStats(null);
        setBookings([]);
      }
    } catch (e: any) {
      setMsg(e?.message || t("services_loadError"));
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
      const updated = await updateMyServicesBusiness(
        active.id,
        { temporarilyClosed: !active.temporarilyClosed },
        { token },
      );
      setMine((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
    } catch (e: any) {
      setMsg(e?.message || t("services_loadError"));
    }
  }

  async function submitForReview() {
    if (!active || !token) return;
    try {
      const updated = await updateMyServicesBusiness(active.id, { submit: true }, { token });
      setMine((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
      setMsg(t("services_submitted"));
    } catch (e: any) {
      setMsg(e?.message || t("services_submitFailed"));
    }
  }

  async function setApptStatus(id: number, status: string) {
    if (!token) return;
    try {
      const updated = await patchServicesBookingStatus(id, status, { token });
      setBookings((prev) => prev.map((a) => (a.id === id ? updated : a)));
      if (active) {
        const overview = await fetchServicesCenterOverview(active.id, { token });
        setStats(overview.stats);
      }
    } catch (e: any) {
      setMsg(e?.message || t("services_loadError"));
    }
  }

  const statTiles = active
    ? [
        { label: t("services_today"), value: String(stats?.todayBookings ?? 0) },
        { label: t("services_pending"), value: String(stats?.pendingConfirmation ?? 0) },
        {
          label: t("services_revenue"),
          value: formatServicesMoney(stats?.revenue ?? 0, active.currency || "USD"),
        },
        {
          label: t("services_completed") || "Completed",
          value: String(stats?.completedAllTime ?? 0),
        },
      ]
    : [];

  return (
    <ServicesShell title={t("services_centerTitle")} subtitle={t("services_centerSubtitle")} scroll={false}>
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
            <Text style={styles.text}>{t("services_noBusiness")}</Text>
            <Pressable testID="auto-center-a961d904" style={styles.primaryBtn} onPress={() => router.push("/services/onboarding" as any)}>
              <Text style={styles.primaryBtnText}>{t("services_addBusiness")}</Text>
            </Pressable>
            <Pressable testID="auto-center-3ff23d01" style={styles.outlineBtn} onPress={() => router.push("/services/verification" as any)}>
              <Text style={styles.outlineBtnText}>
                {t("services_verificationTitle") || "Provider identity verification"}
              </Text>
            </Pressable>
          </View>
        ) : !active ? (
          <Text style={styles.text}>{t("services_notFound")}</Text>
        ) : (
          <>
            {mine.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
                {mine.map((b) => {
                  const selected = b.id === active.id;
                  return (
                    <Pressable testID="auto-center-9f60adce"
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
              <Text style={styles.heroEyebrow}>{t("services_centerTitle")}</Text>
              <Text style={styles.heroTitle}>{active.name}</Text>
              <Text style={styles.heroSub}>
                {servicesStatusLabel(active.status)}
                {active.temporarilyClosed ? ` · ${t("services_closed")}` : ""}
              </Text>
            </LinearGradient>

            <ModuleReviewBanner
              status={active.status}
              reviewStatus={active.reviewStatus}
              autoApproveAt={active.autoApproveAt}
              rejectionReason={active.rejectionReason}
              testID="services-center-review-banner"
            />

            <View style={styles.surface}>
              <View style={styles.quickRow}>
                <Pressable
                  style={styles.primaryBtn}
                  onPress={() =>
                    router.push({
                      pathname: "/services/center-services",
                      params: { businessId: String(active.id), add: "1" },
                    } as any)
                  }
                  testID="services-center-add-service"
                >
                  <Text style={styles.primaryBtnText}>{t("services_addService") || "+ Add Service"}</Text>
                </Pressable>
                {active.identityStatus !== "verified" && !active.identityVerifiedBadge ? (
                  <Pressable
                    style={styles.outlineBtn}
                    onPress={() => router.push("/services/verification" as any)}
                    testID="services-center-verification"
                  >
                    <Text style={styles.outlineBtnText}>
                      {t("services_verificationTitle") || "Complete identity verification"}
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.outlineBtn} testID="services-center-identity-ok">
                    <Text style={styles.outlineBtnText}>
                      {t("services_identityVerified") || "Identity verified"}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.card}>
                <View style={styles.actions}>
                  <Pressable testID="auto-center-bc3fe189" style={styles.outlineBtn} onPress={() => void toggleClosed()}>
                    <Text style={styles.outlineBtnText}>
                      {active.temporarilyClosed ? t("services_markOpen") : t("services_markClosed")}
                    </Text>
                  </Pressable>
                  {["draft", "additional_info_required", "rejected"].includes(active.status) ? (
                    <Pressable testID="auto-center-f1847e8e" style={styles.btn} onPress={() => void submitForReview()}>
                      <Text style={styles.btnText}>{t("services_submitReview")}</Text>
                    </Pressable>
                  ) : null}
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

              <Text style={styles.sectionLabel}>{t("services_myBusiness") || "Provider hub"}</Text>
              <View style={styles.linkList}>
                {LINKS.map((link, idx) => {
                  const tone = TONE_BG[link.tone];
                  return (
                    <Pressable testID="auto-center-70e36282"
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
                        <Text style={styles.linkTitle}>{t(link.titleKey) || link.fallbackTitle}</Text>
                        <Text style={styles.linkBody} numberOfLines={1}>
                          {t(link.bodyKey)}
                        </Text>
                      </View>
                      <Feather name="chevron-right" size={18} color="#94A3B8" />
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.section}>{t("services_recentBookings")}</Text>
              {bookings.length === 0 ? (
                <Text style={styles.muted}>{t("services_noBookings")}</Text>
              ) : (
                bookings.map((a) => (
                  <View key={a.id} style={styles.card}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.title}>#{a.id}</Text>
                      <Text style={styles.badge}>{servicesStatusLabel(a.status)}</Text>
                    </View>
                    <Text style={styles.muted}>
                      {a.serviceNameSnapshot || tr("Service")} · {new Date(a.startsAt).toLocaleString()}
                    </Text>
                    {a.status === "pending_confirmation" ? (
                      <View style={styles.actions}>
                        <Pressable testID="auto-center-3bd012d8" style={styles.btn} onPress={() => void setApptStatus(a.id, "confirmed")}>
                          <Text style={styles.btnText}>{t("services_confirm")}</Text>
                        </Pressable>
                        <Pressable testID="auto-center-2d5ef9a9"
                          style={styles.outlineBtn}
                          onPress={() => void setApptStatus(a.id, "cancelled_by_business")}
                        >
                          <Text style={styles.outlineBtnText}>{t("services_cancel")}</Text>
                        </Pressable>
                      </View>
                    ) : null}
                    {a.status === "confirmed" ? (
                      <Pressable testID="auto-center-44a4afb1" style={styles.outlineBtn} onPress={() => void setApptStatus(a.id, "checked_in")}>
                        <Text style={styles.outlineBtnText}>{t("services_checkIn")}</Text>
                      </Pressable>
                    ) : null}
                    {["checked_in", "in_progress"].includes(a.status) ? (
                      <Pressable testID="auto-center-3a581938" style={styles.btn} onPress={() => void setApptStatus(a.id, "completed")}>
                        <Text style={styles.btnText}>{t("services_complete")}</Text>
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
    </ServicesShell>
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
    paddingHorizontal: 16,
    alignSelf: "flex-start",
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  quickRow: { gap: 8, marginBottom: 8 },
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
    color: FOREST,
    fontWeight: "700",
    fontSize: 11,
    textTransform: "capitalize",
    backgroundColor: MINT,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#A7F3D0",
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
  msg: { color: FOREST, marginTop: 10, fontWeight: "700" },
});