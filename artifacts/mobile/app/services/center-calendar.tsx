import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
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
  fetchServicesCenterCalendar,
  type ServicesBooking,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export default function ServicesCenterCalendarScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const businessId = Number(params.businessId);

  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [bookings, setBookings] = useState<ServicesBooking[]>([]);
  const [blocks, setBlocks] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const range = useMemo(() => {
    const from = startOfDay(anchor);
    const to = endOfDay(addDays(anchor, 6));
    return { from, to };
  }, [anchor]);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId) || businessId <= 0) {
      setError(t("services_notFound"));
      return;
    }
    setError(null);
    const data = await fetchServicesCenterCalendar(
      businessId,
      range.from.toISOString(),
      range.to.toISOString(),
      { token },
    );
    setBookings(data.bookings || []);
    setBlocks(data.blocks || []);
  }, [businessId, range.from, range.to, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("services_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(anchor, i)), [anchor]);

  const weekBookingCount = bookings.length;

  if (!Number.isFinite(businessId) || businessId <= 0) {
    return (
      <ServicesShell title={t("services_calendar")} scroll>
        <View style={styles.emptyCard}>
          <Text style={styles.muted}>{t("services_notFound")}</Text>
          <Pressable testID="auto-center-calendar-166f4c60" style={styles.primaryBtn} onPress={() => router.push("/services/center" as any)}>
            <Text style={styles.primaryBtnText}>{t("services_tabCenter")}</Text>
          </Pressable>
        </View>
      </ServicesShell>
    );
  }

  return (
    <ServicesShell title={t("services_calendar")} subtitle={t("services_calendarSubtitle")} scroll={false}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load()
                .catch((e: Error) => setError(e.message))
                .finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("services_bookings") || t("services_calendar")}</Text>
          <Text style={styles.heroTitle}>{t("services_calendar")}</Text>
          <Text style={styles.heroSub}>{t("services_calendarSubtitle")}</Text>
          {!loading && !error ? (
            <View style={styles.heroPill}>
              <Feather name="calendar" size={14} color={FOREST_DARK} />
              <Text style={styles.heroPillText}>
                {weekBookingCount} {t("services_bookings") || "bookings"}
                {blocks.length > 0
                  ? ` · ${t("services_blocksCount").replace("{{count}}", String(blocks.length))}`
                  : ""}
              </Text>
            </View>
          ) : null}
        </LinearGradient>

        <View style={styles.navCard}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} hitSlop={4} testID="auto-center-calendar-f900bfe9" style={styles.navBtn} onPress={() => setAnchor((d) => addDays(d, -7))}>
            <Feather name="chevron-left" size={20} color={FOREST_DARK} />
          </Pressable>
          <Text style={styles.rangeLabel}>
            {range.from.toLocaleDateString()} – {range.to.toLocaleDateString()}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Next")} hitSlop={4} testID="auto-center-calendar-97baa8df" style={styles.navBtn} onPress={() => setAnchor((d) => addDays(d, 7))}>
            <Feather name="chevron-right" size={20} color={FOREST_DARK} />
          </Pressable>
        </View>

        <Pressable style={styles.todayBtn} onPress={() => setAnchor(startOfDay(new Date()))}>
          <Feather name="crosshair" size={14} color={FOREST} />
          <Text style={styles.todayBtnText}>{tr("Today")}</Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : (
          days.map((day) => {
            const dayStart = startOfDay(day).getTime();
            const dayEnd = endOfDay(day).getTime();
            const dayAppts = bookings.filter((a) => {
              const ts = new Date(a.startsAt).getTime();
              return ts >= dayStart && ts <= dayEnd;
            });
            const isToday = startOfDay(day).getTime() === startOfDay(new Date()).getTime();
            return (
              <View key={day.toISOString()} style={[styles.dayCard, isToday && styles.dayCardToday]}>
                <View style={styles.dayHeader}>
                  <Text style={styles.dayTitle}>
                    {day.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                  </Text>
                  {dayAppts.length > 0 ? (
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>{dayAppts.length}</Text>
                    </View>
                  ) : null}
                </View>
                {dayAppts.length === 0 ? (
                  <Text style={styles.muted}>{t("services_noBookings")}</Text>
                ) : (
                  dayAppts.map((a) => (
                    <View key={a.id} style={styles.appt}>
                      <View style={styles.timeDot} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.apptTitle}>
                          {new Date(a.startsAt).toLocaleTimeString(undefined, {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                          · {a.serviceNameSnapshot || `#${a.id}`}
                        </Text>
                        <Text style={styles.muted}>
                          {servicesStatusLabel(a.status)}
                          {a.customerName ? ` · ${a.customerName}` : ""}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            );
          })
        )}

        {blocks.length > 0 && !loading && !error ? (
          <View style={styles.blocksNote}>
            <Feather name="slash" size={14} color={T.muted} />
            <Text style={styles.muted}>
              {t("services_blocksCount").replace("{{count}}", String(blocks.length))}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  hero: {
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
  heroSub: { fontSize: 13, color: MINT, marginTop: 4, lineHeight: 18 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  navCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 8,
  },
  rangeLabel: { flex: 1, textAlign: "center", fontWeight: "800", color: T.ink, fontSize: 13 },
  navBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  todayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginBottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  todayBtnText: { fontSize: 12, fontWeight: "800", color: FOREST },
  dayCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  dayCardToday: {
    borderColor: FOREST,
    backgroundColor: "#FAFFFE",
  },
  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  dayTitle: { fontWeight: "800", color: T.ink },
  countBadge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  countBadgeText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  appt: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  timeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: FOREST,
    marginTop: 6,
  },
  apptTitle: { fontWeight: "700", color: T.ink, fontSize: 14 },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  emptyCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    gap: 12,
  },
  primaryBtn: {
    marginTop: 4,
    height: 48,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: T.white, fontWeight: "800" },
  blocksNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  err: { color: "#b91c1c", marginTop: 12 },
});