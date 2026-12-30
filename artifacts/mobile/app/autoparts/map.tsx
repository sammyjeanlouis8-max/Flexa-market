import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import { fetchAutopartsStores, type AutopartsStore } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AutopartsMapScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);

  useEffect(() => {
    fetchAutopartsStores({ country: user?.country || country || undefined, limit: 48 }, { token })
      .then((list) => {
        setRows(list);
        setError(null);
      })
      .catch((e) => {
        setRows([]);
        setError(e?.message || tr("Error"));
      })
      .finally(() => setLoading(false));
  }, [token, user?.country, country]);

  return (
    <AutopartsShell title={t("autoparts_map") || "Map"}>
      <Text style={styles.hint}>
        {t("autoparts_mapHint") || "Stores with GPS coordinates near you."}
      </Text>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error ? (
        <Text style={styles.err}>{error}</Text>
      ) : rows.length === 0 ? (
        <Text style={styles.empty}>{t("autoparts_mapEmpty") || "No mapped stores yet."}</Text>
      ) : (
        rows.map((s) => (
          <Pressable
            key={s.id}
            style={styles.card}
            onPress={() => router.push(`/autoparts/${s.id}` as any)}
          >
            <Text style={styles.title}>{s.name}</Text>
            <Text style={styles.meta}>
              {s.latitude != null && s.longitude != null
                ? `${s.city} · ${Number(s.latitude).toFixed(4)}, ${Number(s.longitude).toFixed(4)}`
                : `${s.city} · ${t("autoparts_noMapLocation") || "No map location"}`}
            </Text>
          </Pressable>
        ))
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  hint: { color: T.muted, fontSize: 12, marginBottom: 12 },
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C" },
});
