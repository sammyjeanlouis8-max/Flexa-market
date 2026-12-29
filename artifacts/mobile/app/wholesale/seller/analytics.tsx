import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchSellerAnalytics } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

export default function SellerAnalyticsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchSellerAnalytics>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setData(await fetchSellerAnalytics({ token }));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAnalytics") || "Analytics"} subtitle={t("wholesale_subtitleAnalytics") || "Live wholesale listing and inquiry stats"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : !data ? null : (
          <View style={styles.grid}>
            <Stat label={tr("Active products")} value={data.products.active} />
            <Stat label={tr("Drafts")} value={data.products.draft} />
            <Stat label={tr("Featured")} value={data.products.featured} />
            <Stat label={tr("Total stock units")} value={data.products.totalStock} />
            <Stat label={tr("Open inquiries")} value={data.inquiries.open} />
            <Stat label={tr("Quoted")} value={data.inquiries.quoted} />
            <Stat label={tr("Closed")} value={data.inquiries.closed} />
            <Stat label={tr("Verified depots")} value={data.warehouses.verified} />
            <Stat label={tr("Plan")} value={data.plan} />
            <Stat label={tr("Verification")} value={data.verificationStatus} />
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: {
    width: "47%",
    flexGrow: 1,
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  label: { fontSize: 11, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  value: { marginTop: 4, fontSize: 22, fontWeight: "800", color: T.accent },
  error: { color: T.danger, fontWeight: "700" },
});
