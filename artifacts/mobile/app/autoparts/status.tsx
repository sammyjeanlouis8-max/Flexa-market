import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchMyAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsStatusScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMyAutopartsStores({ token })
      .then((r) => { setRows(r); setError(null); })
      .catch((e) => { setRows([]); setError(e?.message || "Error"); })
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <AutopartsShell title={t("autoparts_registrationStatus") || "Statut"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <View>
          <Text style={styles.empty}>{t("autoparts_noRegistrationBody") || "Aucune inscription."}</Text>
          <Pressable testID="auto-status-a5be6626" style={styles.btn} onPress={() => router.push("/autoparts/register" as any)}>
            <Text style={styles.btnText}>{t("autoparts_register") || "S'inscrire"}</Text>
          </Pressable>
        </View>
      ) : rows.map((s) => (
        <View key={s.id} style={styles.card}>
          <Text style={styles.title}>{s.name}</Text>
          <Text style={styles.meta}>{s.status} · {s.city}</Text>
          {(s.status === "approved" || s.status === "active") ? (
            <Pressable testID="auto-status-ce4ab090" onPress={() => router.push("/autoparts/center" as any)}>
              <Text style={styles.link}>{t("autoparts_openDashboard") || "Dashboard"} →</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  card: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  link: { marginTop: 8, color: T.greenSoft, fontWeight: "800", fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 16 },
  btn: { marginTop: 12, backgroundColor: T.greenSoft, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, alignSelf: "center" },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#B91C1C" },
});
