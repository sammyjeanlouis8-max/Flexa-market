import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useLanguage } from "@/context/LanguageContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

type Match = { title: string; href?: string; subtitle?: string };

/**
 * Unified scan results landing — prefers query-string payload from Smart Scan.
 * Does not invent matches; empty when no API payload was passed.
 */
export default function AutopartsScanResultsScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; q?: string; code?: string; matches?: string }>();
  const mode = String(params.mode || "manual");
  const query = String(params.q || params.code || "");

  const matches = useMemo(() => {
    const raw = params.matches;
    if (!raw || typeof raw !== "string") return [] as Match[];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Match[]) : [];
    } catch {
      return [];
    }
  }, [params.matches]);

  return (
    <AutopartsShell
      title={t("autoparts_scanResults") || "Smart Scan results"}
      subtitle={
        query
          ? `${mode}: ${query}`
          : t("autoparts_scanResultsSub") || "Scan results."
      }
    >
      {matches.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{t("autoparts_noScanMatches") || "No matches"}</Text>
          <Text style={styles.emptyBody}>
            {t("autoparts_noScanMatchesBody") ||
              "No products found. Try again with a photo, barcode, or manual entry."}
          </Text>
          <Pressable style={styles.cta} onPress={() => router.push("/autoparts" as any)}>
            <Text style={styles.ctaText}>{t("autoparts_smartScan") || "Back to Auto Parts"}</Text>
          </Pressable>
        </View>
      ) : (
        matches.map((m, idx) => (
          <Pressable
            key={`${m.title}-${idx}`}
            style={styles.card}
            onPress={() => router.push((m.href || "/autoparts/categories") as any)}
          >
            <Text style={styles.title}>{m.title}</Text>
            {m.subtitle ? <Text style={styles.sub}>{m.subtitle}</Text> : null}
          </Pressable>
        ))
      )}
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: "center",
    padding: 24,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    backgroundColor: T.white,
    gap: 8,
  },
  emptyTitle: { fontWeight: "800", color: T.ink },
  emptyBody: { color: T.muted, fontSize: 12, textAlign: "center", lineHeight: 17 },
  cta: {
    marginTop: 8,
    backgroundColor: T.accent,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 12 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 14 },
  sub: { marginTop: 4, color: T.muted, fontSize: 12 },
});
