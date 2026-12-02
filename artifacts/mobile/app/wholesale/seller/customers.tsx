import { useLanguage } from "@/context/LanguageContext";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchInquiries } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleSellerCustomersScreen() {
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
      setError(e?.message || "Failed to load customers");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const customers = useMemo(() => {
    const map = new Map<
      number,
      { buyerId: number; chats: number; lastAt: string; productTitle: string | null }
    >();
    for (const row of rows) {
      const buyerId = row.buyerId;
      if (!buyerId) continue;
      const prev = map.get(buyerId);
      if (!prev || row.createdAt > prev.lastAt) {
        map.set(buyerId, {
          buyerId,
          chats: (prev?.chats ?? 0) + 1,
          lastAt: row.createdAt,
          productTitle: row.productTitle,
        });
      } else {
        map.set(buyerId, { ...prev, chats: prev.chats + 1 });
      }
    }
    return [...map.values()].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }, [rows]);

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_customersTitle")} subtitle={t("wholesale_customersSubtitle")}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : customers.length === 0 ? (
          <Text style={styles.empty}>
            {t("wholesale_noCustomersBody") ||
              "Customer contacts are derived from real buyer inquiries — never demo names."}
          </Text>
        ) : (
          <View style={styles.list}>
            {customers.map((c) => (
              <Pressable
                key={c.buyerId}
                style={styles.row}
                onPress={() => router.push("/wholesale/seller/inquiries" as any)}
              >
                <Text style={styles.title}>Buyer #{c.buyerId}</Text>
                <Text style={styles.meta}>
                  {c.chats} chat{c.chats === 1 ? "" : "s"} · {c.productTitle || "Wholesale"}
                </Text>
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
