import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchDigitalOrders, type DigitalOrder } from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function DigitalOrdersListScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [role, setRole] = useState<"buyer" | "seller">("buyer");
  const [orders, setOrders] = useState<DigitalOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      setOrders([]);
      return;
    }
    setError(null);
    try {
      setOrders(await fetchDigitalOrders(role, { token }));
    } catch (e: any) {
      setError(e?.message || t("services_loadError") || "Could not load orders");
      setOrders([]);
    }
  }, [token, role, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  if (!token) {
    return (
      <ServicesShell title={t("services_myDigitalOrders") || "My digital orders"} scroll={false}>
        <View style={styles.gate}>
          <Text style={styles.gateText}>{t("services_authRequired") || "Sign in to continue."}</Text>
          <Pressable style={styles.btn} onPress={() => router.push("/auth/login" as any)}>
            <Text style={styles.btnText}>{t("auth_login") || "Log in"}</Text>
          </Pressable>
        </View>
      </ServicesShell>
    );
  }

  return (
    <ServicesShell title={t("services_myDigitalOrders") || "My digital orders"} scroll={false}>
      <View style={styles.roleRow} testID="digital-orders-list">
        {(["buyer", "seller"] as const).map((r) => (
          <Pressable
            key={r}
            style={[styles.roleChip, role === r && styles.roleChipOn]}
            onPress={() => setRole(r)}
            testID={`digital-orders-role-${r}`}
          >
            <Text style={[styles.roleText, role === r && styles.roleTextOn]}>
              {r === "buyer"
                ? t("services_asBuyer") || "Buying"
                : t("services_asSeller") || "Selling"}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
      ) : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={{ paddingBottom: 28, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
              tintColor={T.accent}
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Feather name="inbox" size={28} color={T.muted} />
              <Text style={styles.emptyText}>
                {t("services_noDigitalOrders") || "No orders yet."}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const cents = Number(item.amount_cents ?? item.amountCents ?? 0);
            const title = item.listing_title || item.listingTitle || `Order #${item.id}`;
            return (
              <Pressable
                style={styles.card}
                onPress={() => router.push(`/services/digital/orders/${item.id}` as any)}
                testID={`digital-order-${item.id}`}
              >
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {title}
                </Text>
                <Text style={styles.cardMeta}>
                  #{item.id} · {item.status} · {(cents / 100).toFixed(2)} {item.currency || "USD"}
                </Text>
              </Pressable>
            );
          }}
        />
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  roleRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  roleChip: {
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: T.white,
  },
  roleChipOn: { backgroundColor: T.green, borderColor: T.green },
  roleText: { fontSize: 12, fontWeight: "800", color: T.ink },
  roleTextOn: { color: T.white },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 14,
    marginBottom: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: T.ink },
  cardMeta: { marginTop: 4, fontSize: 12, color: T.muted },
  empty: { alignItems: "center", gap: 10, marginTop: 48 },
  emptyText: { color: T.muted, fontSize: 13 },
  err: { color: "#b91c1c", marginTop: 12 },
  gate: { paddingTop: 32, gap: 12, alignItems: "center" },
  gateText: { color: T.muted, fontSize: 14 },
  btn: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  btnText: { color: T.white, fontWeight: "800" },
});
