import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchInquiries, formatMoney } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

type Row = Awaited<ReturnType<typeof fetchInquiries>>[number] & { quotedUnitPrice?: number | null };

export default function ClosedDealsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [buyer, seller] = await Promise.all([
        fetchInquiries("buyer", { token }),
        fetchInquiries("seller", { token }),
      ]);
      const map = new Map<number, Row>();
      for (const r of [...buyer, ...seller]) {
        if (r.status === "closed") map.set(r.id, r as Row);
      }
      setRows([...map.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleClosedDeals") || "Closed deals"} subtitle={t("wholesale_subtitleClosedDeals") || "Inquiries marked closed — chat-only, no checkout"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No closed deals yet.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((r) => (
              <Pressable testID="auto-deals-670a6b76" key={r.id} style={styles.row} onPress={() => router.push(`/wholesale/inquiries/${r.id}`)}>
                <Text style={styles.title} numberOfLines={1}>{r.productTitle || tr("Inquiry #{0}", r.id)}</Text>
                <Text style={styles.meta}>{tr("Qty")} {r.qty} {tr("· Closed")}</Text>
              </Pressable>
            ))}
          </View>
        )}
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
