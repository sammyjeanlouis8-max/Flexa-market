import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchInquiries } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

export default function SellerInquiriesScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchInquiries>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchInquiries("seller", { token }));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleBuyerInquiries") || "Buyer inquiries"} subtitle={t("wholesale_subtitleBuyerInquiries") || "Quotes and negotiations — chat only"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No inquiries yet.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((r) => (
              <Pressable testID="auto-inquiries-d0ab0e3b"
                key={r.id}
                style={styles.row}
                onPress={() => {
                  if (r.conversationId) router.push(`/chat/${r.conversationId}`);
                  else if (r.productId) router.push(`/wholesale/products/${r.productId}`);
                }}
              >
                <Text style={styles.title}>{r.productTitle || tr("Wholesale inquiry")}</Text>
                <Text style={styles.meta}>
                  {tr("Qty")} {r.qty} · {r.status} · {new Date(r.createdAt).toLocaleDateString()}
                </Text>
                {r.message ? (
                  <Text style={styles.msg} numberOfLines={2}>
                    {r.message}
                  </Text>
                ) : null}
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
  msg: { marginTop: 6, fontSize: 12, color: T.ink },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
