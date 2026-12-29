import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchBlocks, unblockSeller } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

type Row = Awaited<ReturnType<typeof fetchBlocks>>[number];

export default function BlockedSellersScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchBlocks({ token }));
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const onUnblock = async (blockedId: number) => {
    if (!token) return;
    await unblockSeller(blockedId, { token });
    await load();
  };

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleBlocked") || "Blocked sellers"} subtitle={t("wholesale_subtitleBlocked") || "Sellers you have blocked in Flexa Wholesale"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No blocked sellers.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((r) => (
              <View key={r.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{r.blockedName || tr("User #{0}", r.blockedId)}</Text>
                  <Text style={styles.meta}>{r.reason || tr("No reason listed")}</Text>
                </View>
                <Pressable testID="auto-blocked-8e4dd1c4" onPress={() => void onUnblock(r.blockedId)}>
                  <Text style={styles.unblock}>{tr("Unblock")}</Text>
                </Pressable>
              </View>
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
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  unblock: { color: T.accent, fontWeight: "800" },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
