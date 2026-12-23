import { catalogText } from "../../../../../lib/wholesale/catalog";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import {
  fetchWholesaleProducts,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function AdminProductsScreen() {
  const { t,lang } = useLanguage();
  const copy=catalogText(lang);
  const { token,user } = useAuth();
  const allowed=canAccessWholesaleAdmin(user);
  const router = useRouter();
  const [rows, setRows] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token || !allowed) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchWholesaleProducts({}, { token }));
    } catch (e: any) {
      setError(e?.message || "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [token,allowed]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Let the gate redirect guests and render its restrictions for non-admins.
  // Keep the data and UI checks even while navigation is transitioning.
  return (
    <WholesaleGate requireAuth>
      {allowed && <WholesaleShell title={t("wholesale_titleAdminProducts") || "Admin · products"} subtitle={t("wholesale_subtitleAdminProducts") || "Active wholesale catalog"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>No active products.</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((p) => (
              <View key={p.id}><Pressable testID="auto-products-c28959d0"
                style={styles.row}
                onPress={() => router.push(`/wholesale/products/${p.id}`)}
              >
                <Text style={styles.title}>{p.title}</Text>
                <Text style={styles.meta}>
                  {formatMoney(p.unitPrice, p.currency)} · {p.sellerName || `#${p.sellerId}`} ·{" "}
                  {p.country || "—"}
                </Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={{padding:12}} onPress={()=>router.push(`/wholesale/seller/products/${p.id}/edit`)}>
                <Text style={{color:T.forest}}>{copy("edit")}</Text>
              </Pressable></View>
            ))}
          </View>
        )}
      </WholesaleShell>}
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
