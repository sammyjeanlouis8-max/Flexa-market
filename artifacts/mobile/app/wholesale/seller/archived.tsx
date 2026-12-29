import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { OwnerManageBar } from "@/components/owner/OwnerManageBar";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import {
  fetchWholesaleProducts,
  formatMoney,
  publishWholesaleProduct,
  restoreWholesaleProduct,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function WholesaleArchivedScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchWholesaleProducts({ mine: true, status: "archived" }, { token }));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function restore(p: WholesaleProduct, publish = false) {
    if (!token) return;
    setBusyId(p.id);
    try {
      if (publish) await publishWholesaleProduct(p.id, { token });
      else await restoreWholesaleProduct(p.id, { token });
      await load();
    } catch (e: any) {
      setError(e?.message || tr("Restore failed"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleArchived") || "Archived products"} subtitle={t("wholesale_subtitleArchived") || "Hidden from the wholesale catalog"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No archived products.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((p) => (
              <View key={p.id} style={styles.row}>
                <Pressable testID="auto-archived-55867130" onPress={() => router.push(`/wholesale/seller/products/${p.id}/edit` as any)}>
                  <Text style={styles.title}>{p.title}</Text>
                  <Text style={styles.meta}>
                    {formatMoney(p.unitPrice, p.currency)} · {p.country || "—"}
                  </Text>
                </Pressable>
                <OwnerManageBar
                  busy={busyId === p.id}
                  accent={T.accent}
                  actions={[
                    { key: "edit", onPress: () => router.push(`/wholesale/seller/products/${p.id}/edit` as any) },
                    { key: "restore", onPress: () => void restore(p, false) },
                    { key: "publish", onPress: () => void restore(p, true) },
                    {
                      key: "preview",
                      onPress: () => router.push(`/wholesale/products/${p.id}` as any),
                    },
                  ]}
                />
              </View>
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
