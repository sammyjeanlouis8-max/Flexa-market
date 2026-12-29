import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAutopartsCenterRevenue, formatAutopartsMoney } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AutopartsCenterRevenueScreen() {
  const tr = useScreenText();
  const { storeId } = useLocalSearchParams<{ storeId?: string }>();
  const { t } = useLanguage();
  const { token } = useAuth();
  const [report, setData] = useState<Awaited<ReturnType<typeof fetchAutopartsCenterRevenue>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = Number(storeId);
    if (!Number.isFinite(id)) {
      setLoading(false);
      setError(tr("Missing storeId"));
      return;
    }
    setLoading(true);
    let active = true;
    fetchAutopartsCenterRevenue(id, { token })
      .then((d) => {
        if (!active) return;
        setData(d);
        setError(null);
      })
      .catch((e) => { if (active) setError(e?.message || tr("Error")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [storeId, token]);

  return (
    <AutopartsShell title={t("autoparts_revenue") || "Revenue"}>
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : error || !report ? (
        <Text style={styles.err}>{error || t("autoparts_loadError") || "Error"}</Text>
      ) : (
        (report.byCurrency ?? [report]).map((data) => (
        <View key={data.currency}>
          <View style={styles.card}>
            <Text style={styles.label}>{t("autoparts_collectedRevenue") || "Collected revenue"} · {data.currency}</Text>
            <Text style={styles.total}>
              {formatAutopartsMoney(data.breakdown?.collected ?? data.total, data.currency)}
            </Text>
          </View>
          {data.series.map((row) => (
            <View key={row.day} style={styles.row}>
              <Text style={styles.day}>{row.day}</Text>
              <Text style={styles.amt}>
                {formatAutopartsMoney(row.total, data.currency)} · {row.count}
              </Text>
            </View>
          ))}
        </View>
        ))
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 14,
    marginBottom: 12,
  },
  label: { fontSize: 11, fontWeight: "700", color: T.muted, textTransform: "uppercase" },
  total: { marginTop: 6, fontSize: 24, fontWeight: "900", color: T.greenSoft },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: T.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: T.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 6,
  },
  day: { color: T.ink, fontWeight: "600" },
  amt: { color: T.ink, fontWeight: "800" },
  err: { color: "#B91C1C" },
});
