/**
 * Driver dashboard — available deliveries + stats
 */
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, formatWhen, money } from "@/lib/request";
import { useScreenText } from "@/hooks/useScreenText";

type Delivery = {
  id: number;
  status?: string;
  pickupCity?: string | null;
  deliveryCity?: string | null;
  priceUsd?: number | null;
  feeUsd?: number | null;
  trackingNumber?: string | null;
  createdAt?: string;
};

export default function DriverDashboardScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const { country } = useMarketplace();
  const [tab, setTab] = useState<"available" | "mine">(country === "Haiti" ? "mine" : "available");
  const [available, setAvailable] = useState<Delivery[] | null>(null);
  const [mine, setMine] = useState<Delivery[] | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [appStatus, setAppStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const app = await apiRequest<any>("/driver/my-application", { token }).catch(() => null);
        setAppStatus(app?.driver?.status || app?.application?.status || null);
        const [av, my, st] = await Promise.all([
          // Haiti available offers live on /delivery/deliveries (satellite one-offer UI).
          country === "Haiti" ? Promise.resolve([]) : apiRequest<any>("/delivery/available", { token }).catch(() => []),
          apiRequest<any>("/delivery/my", { token }).catch(() => []),
          apiRequest<any>("/delivery/driver/stats", { token }).catch(() => null),
        ]);
        setAvailable(Array.isArray(av) ? av : av.deliveries ?? av.items ?? []);
        setMine(Array.isArray(my) ? my : my.deliveries ?? my.items ?? []);
        setStats(st);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load dashboard"));
      } finally {
        setRefreshing(false);
      }
    },
    [token, country],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load();
    }, [authLoading, token, router, load]),
  );

  const accept = async (id: number) => {
    if (!token) return;
    setBusyId(id);
    try {
      await apiRequest(`/delivery/${id}/accept`, { token, method: "POST", body: {} });
      Alert.alert(tr("Accepted"), tr("Delivery assigned to you."));
      await load();
      setTab("mine");
    } catch (e) {
      Alert.alert(tr("Accept failed"), e instanceof Error ? e.message : tr("Try again"));
    } finally {
      setBusyId(null);
    }
  };

  const list = tab === "available" ? available : mine;
  const isOnline =
    stats?.driver?.isOnline === true ||
    stats?.isOnline === true ||
    appStatus === "approved" ||
    appStatus === "active";
  const onlineLabel = isOnline ? tr("Online · ready for jobs") : tr("Status: {0}", appStatus || "offline");

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Driver dashboard")} showBack />

      <View style={styles.hero}>
        <View style={styles.heroDecorA} />
        <View style={styles.heroDecorB} />
        <Text style={styles.heroEyebrow}>LIVREZÒN · DRIVER</Text>
        <View style={styles.heroStatusRow}>
          <View style={[styles.statusDot, isOnline && styles.statusDotOn]} />
          <Text style={styles.heroTitle}>{onlineLabel}</Text>
        </View>
        <Text style={styles.heroSub}>
          {country === "Haiti"
            ? tr("Haiti offers open in Livrezòn — tap Available for satellite feed.")
            : tr("Accept nearby deliveries and track milestones in My jobs.")}
        </Text>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <View style={styles.statIcon}>
            <Feather name="activity" size={16} color={colors.flexaGreen} />
          </View>
          <Text style={styles.statLabel}>{tr("Status")}</Text>
          <Text style={styles.statValue}>{appStatus || "—"}</Text>
        </View>
        <View style={styles.stat}>
          <View style={styles.statIcon}>
            <Feather name="package" size={16} color={colors.flexaOrange} />
          </View>
          <Text style={styles.statLabel}>{tr("Deliveries")}</Text>
          <Text style={styles.statValue}>{stats?.deliveryCount ?? stats?.completed ?? "—"}</Text>
        </View>
        <View style={styles.stat}>
          <View style={styles.statIcon}>
            <Feather name="dollar-sign" size={16} color={colors.flexaEmerald} />
          </View>
          <Text style={styles.statLabel}>{tr("Earnings")}</Text>
          <Text style={styles.statValue}>{money(stats?.earningsTotal ?? stats?.earnings ?? 0)}</Text>
        </View>
      </View>

      <View style={styles.quickRow}>
        {(
          [
            {
              icon: "radio" as const,
              label: tr("Livrezòn"),
              onPress: () => router.push("/delivery/deliveries"),
            },
            {
              icon: "map" as const,
              label: tr("Available"),
              onPress: () =>
                country === "Haiti" ? router.push("/delivery/deliveries") : setTab("available"),
            },
            {
              icon: "briefcase" as const,
              label: tr("My jobs"),
              onPress: () => setTab("mine"),
            },
            {
              icon: "file-text" as const,
              label: tr("Apply"),
              onPress: () => router.push("/driver-apply"),
            },
          ] as const
        ).map((action) => (
          <Pressable key={action.label} style={styles.quickTile} onPress={action.onPress}>
            <View style={styles.quickIcon}>
              <Feather name={action.icon} size={16} color={colors.flexaGreen} />
            </View>
            <Text style={styles.quickLabel}>{action.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.tabs}>
        {(["available", "mine"] as const).map((t) => (
          <Pressable
            testID="auto-driver-dashboard-8a9c46ec"
            key={t}
            style={[styles.tab, tab === t && styles.tabOn]}
            onPress={() =>
              t === "available" && country === "Haiti"
                ? router.push("/delivery/deliveries")
                : setTab(t)
            }
          >
            <Text style={[styles.tabText, tab === t && { color: "#fff" }]}>
              {t === "available" ? tr("Available") : tr("My jobs")}
            </Text>
          </Pressable>
        ))}
      </View>
      {list === null && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : (
        <FlatList
          data={list ?? []}
          keyExtractor={(d) => String(d.id)}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.flexaGreen} />
          }
          contentContainerStyle={!(list && list.length) ? { flexGrow: 1, justifyContent: "center", padding: 24 } : { padding: 16 }}
          ListHeaderComponent={
            error ? (
              <View style={styles.banner}>
                <Text style={styles.bannerText}>{error}</Text>
              </View>
            ) : appStatus && appStatus !== "approved" && appStatus !== "active" ? (
              <Pressable testID="auto-driver-dashboard-6b2f8523" style={styles.banner} onPress={() => router.push("/driver-apply")}>
                <Text style={styles.bannerText}>{tr("Application status:")} {appStatus}{tr(". Tap to review.")}</Text>
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Feather name="truck" size={32} color="#94A3B8" />
              <Text style={styles.empty}>{tr("No deliveries here")}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.route}>
                {item.pickupCity || tr("Pickup")} → {item.deliveryCity || tr("Dropoff")}
              </Text>
              <Text style={styles.meta}>
                {item.status?.replace(/_/g, " ")} · {formatWhen(item.createdAt)}
              </Text>
              {item.trackingNumber ? <Text style={styles.meta}>{item.trackingNumber}</Text> : null}
              <Text style={styles.pay}>{money(item.priceUsd ?? item.feeUsd ?? 0)}</Text>
              {tab === "available" ? (
                <Pressable
                  style={[styles.btn, busyId === item.id && { opacity: 0.6 }]}
                  disabled={busyId === item.id}
                  onPress={() => void accept(item.id)}
                  testID={`driver-accept-${item.id}`}
                >
                  <Text style={styles.btnText}>{busyId === item.id ? tr("Accepting…") : tr("Accept")}</Text>
                </Pressable>
              ) : (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <Pressable
                    style={styles.btn}
                    onPress={() => router.push(`/delivery/job/${item.id}`)}
                    testID={`driver-open-job-${item.id}`}
                  >
                    <Text style={styles.btnText}>{tr("Open job · milestones & PIN")}</Text>
                  </Pressable>
                  {item.trackingNumber ? (
                    <Pressable testID="auto-driver-dashboard-90e8422d" onPress={() => router.push(`/track/${item.trackingNumber}`)}>
                      <Text style={styles.link}>{tr("Track")}</Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.light.background },
  hero: {
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: colors.radius + 4,
    padding: 16,
    overflow: "hidden",
    backgroundColor: colors.flexaGreenDeep,
  },
  heroDecorA: {
    position: "absolute",
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: "rgba(255,255,255,0.08)",
    top: -28,
    right: -10,
  },
  heroDecorB: {
    position: "absolute",
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "rgba(255,255,255,0.06)",
    bottom: 10,
    left: 16,
  },
  heroEyebrow: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  heroStatusRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "rgba(255,255,255,0.35)",
  },
  statusDotOn: { backgroundColor: "#34D399" },
  heroTitle: { color: "#fff", fontSize: 18, fontWeight: "900", flex: 1, textTransform: "capitalize" },
  heroSub: { color: "rgba(255,255,255,0.82)", fontSize: 13, lineHeight: 18, marginTop: 8, fontWeight: "600" },
  stats: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  stat: {
    flex: 1,
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 10,
  },
  statIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  statLabel: { fontSize: 11, color: colors.light.mutedForeground, fontWeight: "700" },
  statValue: { marginTop: 4, fontWeight: "800", color: colors.light.text, textTransform: "capitalize" },
  quickRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  quickTile: {
    width: "23%",
    flexGrow: 1,
    minWidth: 72,
    backgroundColor: colors.light.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.light.border,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    gap: 6,
  },
  quickIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.flexaEmeraldLight,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: { fontSize: 11, fontWeight: "800", color: colors.light.text, textAlign: "center" },
  tabs: { flexDirection: "row", gap: 8, paddingHorizontal: 16 },
  tab: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: colors.light.border,
    alignItems: "center",
    justifyContent: "center",
  },
  tabOn: { backgroundColor: colors.flexaGreen, borderColor: colors.flexaGreen },
  tabText: { fontWeight: "700", color: "#64748B" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  banner: { backgroundColor: "#FEF2F2", padding: 10, borderRadius: 10, marginBottom: 10 },
  bannerText: { color: "#B91C1C" },
  empty: { color: "#94A3B8", fontWeight: "600" },
  card: {
    backgroundColor: colors.light.card,
    borderRadius: colors.radius,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: 14,
    marginBottom: 10,
  },
  route: { fontWeight: "800", color: colors.light.text },
  meta: { color: "#64748B", fontSize: 12, marginTop: 4, textTransform: "capitalize" },
  pay: { marginTop: 8, fontWeight: "800", color: colors.flexaGreen, fontSize: 16 },
  btn: {
    marginTop: 12,
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: "#fff", fontWeight: "800" },
  link: { marginTop: 10, color: colors.flexaGreen, fontWeight: "800" },
});
