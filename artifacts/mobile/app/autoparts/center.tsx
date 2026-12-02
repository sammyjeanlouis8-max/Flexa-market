import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchMyAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsCenterScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [store, setStore] = useState<AutopartsStore | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMyAutopartsStores({ token })
      .then((rows) => {
        setStore(rows.find((s) => s.status === "approved" || s.status === "active") || rows[0] || null);
        setError(null);
      })
      .catch((e) => setError(e?.message || "Error"))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <AutopartsShell title={t("autoparts_merchantTitle") || "Autoparts Center"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : !store ? (
        <Pressable style={styles.btn} onPress={() => router.push("/autoparts/register" as any)}>
          <Text style={styles.btnText}>{t("autoparts_register") || "S'inscrire"}</Text>
        </Pressable>
      ) : (
        <View>
          <Text style={styles.title}>{store.name}</Text>
          <Text style={styles.meta}>{store.status} · {store.city}</Text>
          <Pressable style={styles.row} onPress={() => router.push("/autoparts/register" as any)}>
            <Text style={styles.rowText}>{t("autoparts_editStore") || "Edit store profile"}</Text>
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push(`/autoparts/add-product?storeId=${store.id}` as any)}>
            <Text style={styles.rowText}>{t("autoparts_addProduct") || "Ajouter un produit"}</Text>
          </Pressable>
          <Pressable style={styles.row} onPress={() => router.push(`/autoparts/inventory?storeId=${store.id}` as any)}>
            <Text style={styles.rowText}>{t("autoparts_inventory") || "Inventaire"}</Text>
          </Pressable>
        </View>
      )}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: "900", color: T.ink },
  meta: { color: T.muted, marginTop: 4, marginBottom: 12 },
  row: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 14, marginBottom: 8 },
  rowText: { fontWeight: "800", color: T.ink },
  btn: { backgroundColor: T.greenSoft, borderRadius: 999, paddingVertical: 12, alignItems: "center" },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#B91C1C" },
});
