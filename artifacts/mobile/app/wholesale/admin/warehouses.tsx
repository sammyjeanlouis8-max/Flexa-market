import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { hasMinRole } from "@/lib/adminAccess";
import {
  fetchWarehouses,
  patchWarehouse,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

const FILTERS = [
  "manual_review",
  "needs_information",
  "verified",
  "rejected",
  "suspended",
  "all",
] as const;

const ACTIONABLE = new Set([
  "pending",
  "under_review",
  "manual_review",
  "auto_review",
  "needs_information",
  "verified",
  "suspended",
]);

export default function AdminWarehousesScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const [rows, setRows] = useState<WholesaleWarehouse[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("manual_review");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchWarehouses(
        {
          admin: true,
          verified: false,
          status: filter === "all" ? undefined : filter,
        },
        { token },
      );
      setRows(list);
    } catch (e: any) {
      setError(e?.message || "Failed to load warehouses");
    } finally {
      setLoading(false);
    }
  }, [token, filter]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const setStatus = async (
    w: WholesaleWarehouse,
    verificationStatus: string,
    rejectionReason?: string | null,
  ) => {
    if (!token) return;
    if (!hasMinRole(user as any, "admin")) {
      Alert.alert("Admin only", "Depot verification requires Admin or Super Admin.");
      return;
    }
    try {
      await patchWarehouse(
        w.id,
        {
          verificationStatus,
          rejectionReason: rejectionReason ?? null,
        },
        { token },
      );
      await load();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Update failed");
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdminDepots") || "Admin · depots"} subtitle={t("wholesale_subtitleAdminDepots") || "Worldwide verification · audit trail on server"}>
        <View style={styles.filters}>
          {FILTERS.map((f) => (
            <Pressable
              testID={`admin-wh-filter-${f}`}
              key={f}
              style={[styles.chip, filter === f && styles.chipOn]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextOn]}>{f}</Text>
            </Pressable>
          ))}
        </View>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>No warehouses in this filter.</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((w) => (
              <View key={w.id} style={styles.card} testID={`admin-warehouse-${w.id}`}>
                <Text style={styles.title}>{w.name}</Text>
                <Text style={styles.meta}>
                  {w.sellerName || `Seller #${w.sellerId}`} · {w.city}, {w.country}
                </Text>
                {w.address ? <Text style={styles.meta}>{w.address}</Text> : null}
                <Text style={styles.meta}>
                  {w.warehouseType || "private"} · {w.addressVisibility || "private"}
                  {w.acceptsCustomers ? " · pickup" : ""}
                </Text>
                <Text style={styles.status}>
                  {w.verificationStatus}
                  {w.verificationMethod ? ` · ${w.verificationMethod}` : ""}
                  {w.verificationReason ? ` · ${w.verificationReason}` : ""}
                </Text>
                {ACTIONABLE.has(String(w.verificationStatus)) ? (
                  <View style={styles.actions}>
                    <Pressable
                      testID={`admin-wh-approve-${w.id}`}
                      style={styles.verify}
                      onPress={() => void setStatus(w, "verified")}
                    >
                      <Text style={styles.verifyText}>Approve</Text>
                    </Pressable>
                    <Pressable
                      testID={`admin-wh-info-${w.id}`}
                      style={styles.info}
                      onPress={() => void setStatus(w, "needs_information", "Additional documents required")}
                    >
                      <Text style={styles.infoText}>Need info</Text>
                    </Pressable>
                    <Pressable
                      testID={`admin-wh-reject-${w.id}`}
                      style={styles.reject}
                      onPress={() => void setStatus(w, "rejected", "Failed verification review")}
                    >
                      <Text style={styles.rejectText}>Reject</Text>
                    </Pressable>
                    <Pressable
                      testID={`admin-wh-suspend-${w.id}`}
                      style={styles.suspend}
                      onPress={() => void setStatus(w, "suspended")}
                    >
                      <Text style={styles.suspendText}>Suspend</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipOn: { backgroundColor: T.accentSoft, borderColor: T.accent },
  chipText: { fontSize: 11, fontWeight: "800", color: T.muted },
  chipTextOn: { color: T.forest },
  list: { gap: 10 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 16, fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, fontSize: 13, color: T.muted },
  status: { marginTop: 8, fontSize: 12, fontWeight: "800", color: T.warn, textTransform: "uppercase" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  verify: { backgroundColor: T.accent, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  verifyText: { color: T.white, fontWeight: "800", fontSize: 12 },
  info: { backgroundColor: T.mint, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  infoText: { color: T.forest, fontWeight: "800", fontSize: 12 },
  reject: { backgroundColor: "#FEE2E2", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  rejectText: { color: T.danger, fontWeight: "800", fontSize: 12 },
  suspend: { backgroundColor: "#FEF3C7", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  suspendText: { color: T.warn, fontWeight: "800", fontSize: 12 },
  empty: { color: T.muted, fontWeight: "600", marginTop: 12 },
  error: { color: T.danger, fontWeight: "700" },
});
