import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsListings, formatAutopartsMoney, type AutopartsListing } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsInventoryScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { storeId } = useLocalSearchParams<{ storeId?: string }>();
  const [rows, setRows] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAutopartsListings({ storeId: storeId ? Number(storeId) : undefined, limit: 100 }, { token })
      .then((r) => { setRows(r); setError(null); })
      .catch((e) => { setRows([]); setError(e?.message || "Error"); })
      .finally(() => setLoading(false));
  }, [storeId, token]);

  return (
    <AutopartsShell title={t("autoparts_inventory") || "Inventaire"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyInventoryBody") || "Inventaire vide."}</Text>
      ) : rows.map((item) => (
        <Pressable key={item.id} style={styles.row} onPress={() => router.push(`/autoparts/product/${item.id}` as any)}>
          <Text style={styles.title}>{item.title}</Text>
          <Text style={styles.meta}>{formatAutopartsMoney(item.price, item.currency)} · {item.status}</Text>
          <Pressable
            style={styles.editBtn}
            onPress={() =>
              router.push({
                pathname: "/autoparts/add-product",
                params: { editId: String(item.id), storeId: storeId ? String(storeId) : undefined },
              } as any)
            }
            testID={`autoparts-inventory-edit-${item.id}`}
          >
            <Text style={styles.editText}>{t("common_edit") || "Edit"}</Text>
          </Pressable>
        </Pressable>
      ))}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  row: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  editBtn: {
    alignSelf: "flex-start",
    marginTop: 10,
    backgroundColor: T.ink,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  editText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C" },
});
