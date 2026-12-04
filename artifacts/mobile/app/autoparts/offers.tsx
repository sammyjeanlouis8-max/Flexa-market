import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsRequests, type AutopartsPartRequest } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsOffersScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<AutopartsPartRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAutopartsRequests({ token })
      .then((r) => { setRows(r); setError(null); })
      .catch((e) => { setRows([]); setError(e?.message || "Error"); })
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <AutopartsShell title={t("autoparts_myRequests") || "Mes demandes"}>
      {loading ? <ActivityIndicator color={T.accent} /> : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_emptyRequestsBody") || "Aucune demande."}</Text>
      ) : rows.map((r) => (
        <View key={r.id} style={styles.card}>
          <Text style={styles.title}>{r.title}</Text>
          <Text style={styles.meta}>{r.status}{r.offerCount != null ? ` · ${r.offerCount}` : ""}</Text>
        </View>
      ))}
    </AutopartsShell>
  );
}
const styles = StyleSheet.create({
  card: { backgroundColor: T.white, borderRadius: 12, borderWidth: 1, borderColor: T.border, padding: 12, marginBottom: 8 },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C" },
});
