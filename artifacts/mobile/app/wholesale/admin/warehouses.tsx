import { useAdminDialogs } from "@/components/admin/AdminDialogs";
import { useControlUI } from "@/components/admin/ControlUI";
import { useScreenText } from "@/hooks/useScreenText";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { AdminPager } from "@/components/wholesale/AdminPager";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { hasMinRole } from "@/lib/adminAccess";
import {
  fetchWarehousesPage,
  patchWarehouse,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";

const FILTERS = [
  "pending",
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
  const tr = useScreenText();
  const ui = useControlUI();
  const [busy, setBusy] = useState(false);
  const { confirm, askReason, closeReason, reasonSheet } = useAdminDialogs(busy);
  const { token, user } = useAuth();
  const { country, status } = useLocalSearchParams<{ country?: string; status?: string }>();
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const revision = useRef(0);
  const [rows, setRows] = useState<WholesaleWarehouse[]>([]);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>(status === "pending" ? "pending" : status === "all" ? "all" : "manual_review");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    const request = ++revision.current;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchWarehousesPage(
        {
          admin: true,
          country,
          verified: false,
          limit: 30,
          offset: (page - 1) * 30,
          status: filter === "all" ? undefined : filter,
        },
        { token },
      );
      if (request !== revision.current) return;
      setRows(list.warehouses);
      setHasMore(list.pagination.hasMore);
      if (!list.warehouses.length && page > 1) setPage(page - 1);
    } catch (e: any) {
      if (request === revision.current) setError(e?.message || tr("Could not load. Try again."));
    } finally {
      if (request === revision.current) setLoading(false);
    }
  }, [token, filter, country, page]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => { revision.current++; };
    }, [load]),
  );

  const setStatus = async (
    w: WholesaleWarehouse,
    verificationStatus: string,
    rejectionReason?: string | null,
  ) => {
    if (!token || busy) return;
    if (!hasMinRole(user as any, "admin")) {
      Alert.alert(tr("Admin only"), tr("Depot verification requires Admin or Super Admin."));
      return;
    }
    setBusy(true);
    try {
      await patchWarehouse(
        w.id,
        {
          verificationStatus,
          rejectionReason: rejectionReason ?? null,
        },
        { token },
      );
      closeReason();
      await load();
    } catch (e: any) {
      Alert.alert(tr("Error"), e?.message || tr("Update failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdminDepots") || "Admin · depots"} subtitle={t("wholesale_subtitleAdminDepots") || "Worldwide verification · audit trail on server"}>
        {reasonSheet}
        <View style={styles.filters}>
          {FILTERS.map((f) => (
            <Pressable
              testID={`admin-wh-filter-${f}`}
              key={f}
              style={[styles.chip, filter === f && styles.chipOn]}
              onPress={() => { setPage(1); setFilter(f); }}
            >
              <Text style={[styles.chipText, filter === f && styles.chipTextOn]}>{ui.tr(f, f.replace(/_/g, " "))}</Text>
            </Pressable>
          ))}
        </View>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No warehouses in this filter.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((w) => (
              <View key={w.id} style={styles.card} testID={`admin-warehouse-${w.id}`}>
                <Text style={styles.title}>{w.name}</Text>
                <Text style={styles.meta}>
                  {w.sellerName || `${tr("Seller")} #${w.sellerId}`} · {w.city}, {w.country}
                </Text>
                {w.address ? <Text style={styles.meta}>{w.address}</Text> : null}
                <Text style={styles.meta}>
                  {tr(String(w.warehouseType || "private").replace(/_/g, " "))}
                  {w.acceptsCustomers ? ` · ${tr("Pickup on site")}` : ""}
                </Text>
                <Text style={styles.status}>
                  {ui.tr(String(w.verificationStatus), String(w.verificationStatus).replace(/_/g, " "))}
                                    {w.verificationReason ? ` · ${w.verificationReason}` : ""}
                </Text>
                {ACTIONABLE.has(String(w.verificationStatus)) ? (
                  <View style={styles.actions}>
                    {w.verificationStatus !== "verified" ? <Pressable
                      testID={`admin-wh-approve-${w.id}`}
                      style={styles.verify}
                      disabled={busy}
                      onPress={() => confirm(tr("Approve the depot {0}?", w.name), () => void setStatus(w, "verified"))}
                    >
                      <Text style={styles.verifyText}>{tr("Approve")}</Text>
                    </Pressable> : null}
                    <Pressable
                      testID={`admin-wh-info-${w.id}`}
                      style={styles.info}
                      disabled={busy}
                      onPress={() => askReason(tr("What information is missing for {0}?", w.name), (reason) => void setStatus(w, "needs_information", reason))}
                    >
                      <Text style={styles.infoText}>{tr("Need info")}</Text>
                    </Pressable>
                    <Pressable
                      testID={`admin-wh-reject-${w.id}`}
                      style={styles.reject}
                      disabled={busy}
                      onPress={() => askReason(tr("Reject the depot {0}?", w.name), (reason) => void setStatus(w, "rejected", reason))}
                    >
                      <Text style={styles.rejectText}>{tr("Reject")}</Text>
                    </Pressable>
                    {w.verificationStatus !== "suspended" ? <Pressable
                      testID={`admin-wh-suspend-${w.id}`}
                      style={styles.suspend}
                      disabled={busy}
                      onPress={() => askReason(tr("Suspend {0}?", w.name), (reason) => void setStatus(w, "suspended", reason))}
                    >
                      <Text style={styles.suspendText}>{tr("Suspend")}</Text>
                    </Pressable> : null}
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}
        {!loading && !error && <AdminPager page={page} setPage={setPage} hasMore={hasMore}/>}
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
  verify: { backgroundColor: T.accent, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 10 },
  verifyText: { color: T.white, fontWeight: "800", fontSize: 12 },
  info: { backgroundColor: T.mint, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 10 },
  infoText: { color: T.forest, fontWeight: "800", fontSize: 12 },
  reject: { backgroundColor: "#FEE2E2", paddingHorizontal: 12, paddingVertical: 12, borderRadius: 10 },
  rejectText: { color: T.danger, fontWeight: "800", fontSize: 12 },
  suspend: { backgroundColor: "#FEF3C7", paddingHorizontal: 12, paddingVertical: 12, borderRadius: 10 },
  suspendText: { color: T.warn, fontWeight: "800", fontSize: 12 },
  empty: { color: T.muted, fontWeight: "600", marginTop: 12 },
  error: { color: T.danger, fontWeight: "700" },
});
