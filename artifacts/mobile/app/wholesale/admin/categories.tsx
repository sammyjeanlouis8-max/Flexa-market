import { useAdminPage, AdminPager } from "@/components/wholesale/AdminPager";
import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchAdminCategories } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AdminCategoriesScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const { rows, loading, error, retry, pager } = useAdminPage(fetchAdminCategories, token);

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdminCategories") || "Categories"} subtitle={t("wholesale_subtitleAdminCategories") || "Super Admin · product category counts"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Pressable accessibilityRole="button" onPress={retry} style={styles.row}>
            <Text style={styles.error}>{error} · {t("wholesale_retry")}</Text>
          </Pressable>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No categorized products.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((r) => (
              <View key={String(r.category)} style={styles.row}>
                <Text style={styles.title}>{r.category || tr("Uncategorized")}</Text>
                <Text style={styles.meta}>{tr("{0} active of {1}", r.active, r.count)}</Text>
              </View>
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
