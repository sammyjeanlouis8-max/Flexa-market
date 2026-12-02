import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import {
  fetchMyDriverApplication,
  type DriverApplication,
  type DriverRecord,
} from "@/lib/driverApi";

function statusTone(status: string): { bg: string; fg: string; label: string } {
  const s = status.toLowerCase();
  if (s === "approved" || s === "active") return { bg: "#DCFCE7", fg: "#166534", label: status };
  if (s === "pending" || s === "submitted" || s === "under_review") {
    return { bg: "#FEF3C7", fg: "#92400E", label: status };
  }
  if (s === "rejected" || s === "suspended") return { bg: "#FEE2E2", fg: "#991B1B", label: status };
  if (s === "draft") return { bg: "#E0F2FE", fg: "#075985", label: status };
  return { bg: "#F1F5F9", fg: "#334155", label: status || "unknown" };
}

export default function DriverStatusScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user, isLoading: authLoading } = useAuth();
  const [application, setApplication] = useState<DriverApplication | null>(null);
  const [driver, setDriver] = useState<DriverRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const data = await fetchMyDriverApplication({ token });
      setApplication(data.application);
      setDriver(data.driver);
    } catch (e: any) {
      setError(e?.message || "Could not load application status");
      setApplication(null);
      setDriver(null);
    }
  }, [token]);

  useEffect(() => {
    if (authLoading) return;
    if (!token || !user) {
      router.replace("/auth/login" as any);
      return;
    }
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [authLoading, token, user, router, load]);

  const tone = statusTone(application?.status || driver?.status || "");

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.topBar}>
        <Pressable
          style={styles.back}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <Feather name="arrow-left" size={20} color="#0F172A" />
        </Pressable>
        <Text style={styles.title}>Driver application status</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor="#F97316"
          />
        }
        testID="driver-status"
      >
        {loading ? (
          <ActivityIndicator color="#F97316" style={{ marginTop: 40 }} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : !application && !driver ? (
          <View style={styles.empty}>
            <Feather name="truck" size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No application yet</Text>
            <Text style={styles.emptyBody}>Start a Flexa Driver application when you are ready.</Text>
            <Pressable style={styles.cta} onPress={() => router.push("/driver-apply" as any)}>
              <Text style={styles.ctaText}>Apply to drive</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={[styles.badge, { backgroundColor: tone.bg }]}>
              <Text style={[styles.badgeText, { color: tone.fg }]}>
                {(application?.status || driver?.status || "unknown").toUpperCase()}
              </Text>
            </View>

            {application ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>
                  {[application.firstName, application.lastName].filter(Boolean).join(" ") ||
                    "Driver applicant"}
                </Text>
                <Text style={styles.meta}>
                  {[application.city, application.vehicleType].filter(Boolean).join(" · ") ||
                    "Application on file"}
                </Text>
                {application.adminNote ? (
                  <Text style={styles.note}>Note: {application.adminNote}</Text>
                ) : null}
                {application.updatedAt || application.createdAt ? (
                  <Text style={styles.meta}>
                    Updated{" "}
                    {new Date(
                      application.updatedAt || application.createdAt || "",
                    ).toLocaleString()}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {driver ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Driver profile</Text>
                <Text style={styles.meta}>
                  Status: {driver.status}
                  {driver.rating != null ? ` · ★ ${Number(driver.rating).toFixed(1)}` : ""}
                </Text>
                <Text style={styles.meta}>
                  Deliveries: {driver.deliveryCount ?? 0}
                </Text>
                {driver.status === "active" ? (
                  <Pressable
                    style={styles.cta}
                    onPress={() => router.push("/driver-dashboard" as any)}
                  >
                    <Text style={styles.ctaText}>Open driver dashboard</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {application?.status === "draft" ? (
              <Pressable style={styles.cta} onPress={() => router.push("/driver-apply" as any)}>
                <Text style={styles.ctaText}>Continue application</Text>
              </Pressable>
            ) : null}

            {application?.status === "rejected" ? (
              <Pressable style={styles.cta} onPress={() => router.push("/driver-apply" as any)}>
                <Text style={styles.ctaText}>Update and resubmit</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 16 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  title: { fontSize: 16, fontWeight: "800", color: "#0F172A", flex: 1, textAlign: "center" },
  error: { color: "#B91C1C", fontWeight: "700", marginTop: 24 },
  empty: {
    alignItems: "center",
    marginTop: 40,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
  },
  emptyTitle: { fontWeight: "800", color: "#0F172A", fontSize: 16 },
  emptyBody: { color: "#64748B", textAlign: "center", fontSize: 13 },
  badge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
  },
  badgeText: { fontWeight: "900", fontSize: 12 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 12,
  },
  cardTitle: { fontWeight: "800", color: "#0F172A", fontSize: 15 },
  meta: { color: "#64748B", fontSize: 12, marginTop: 4 },
  note: { color: "#92400E", fontSize: 12, marginTop: 8, fontWeight: "600" },
  cta: {
    marginTop: 12,
    backgroundColor: "#166534",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  ctaText: { color: "#fff", fontWeight: "900" },
});
