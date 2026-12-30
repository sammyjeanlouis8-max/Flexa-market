import { useAdminPage, AdminPager } from "@/components/wholesale/AdminPager";
import { useRouter, useLocalSearchParams } from "expo-router";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchAdminSellers } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AdminSellersScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { country } = useLocalSearchParams<{ country?: string }>();
  const fetchPage=React.useCallback((opts: {token:string;page:number;signal:AbortSignal})=>fetchAdminSellers({...opts,country}),[country]);
  const { rows, loading, error, retry, pager } = useAdminPage(fetchPage, token);

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdminSellers") || "Sellers"} subtitle={t("wholesale_subtitleAdminSellers") || "Super Admin · warehouse sellers"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Pressable accessibilityRole="button" onPress={retry} style={styles.row}>
            <Text style={styles.error}>{error} · {t("wholesale_retry")}</Text>
          </Pressable>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No sellers with warehouses.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((r) => (
              <Pressable testID="auto-sellers-469d95ff" key={r.sellerId} style={styles.row} onPress={() => router.push(`/wholesale/stores/${r.sellerId}`)}>
                <Text style={styles.title}>{r.sellerName || `${tr("Seller")} #${r.sellerId}`}</Text>
                <Text style={styles.meta}>
                  {tr("{0} of {1} depots verified", r.verified, r.warehouses)}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {!loading && !error && <AdminPager {...pager} />}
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
