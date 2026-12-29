import { useAdminPage, AdminPager } from "@/components/wholesale/AdminPager";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchAdminChats } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AdminChatModerationScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const { country } = useLocalSearchParams<{ country?: string }>();
  const router = useRouter();
  const { rows, loading, error, retry, pager } = useAdminPage(useCallback((opts: Parameters<typeof fetchAdminChats>[0]) => fetchAdminChats({...opts,country}), [country]), token);

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdminChats") || "Chat moderation"} subtitle={t("wholesale_subtitleAdminChats") || "Super Admin · wholesale conversations"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Pressable accessibilityRole="button" onPress={retry} style={styles.row}>
            <Text style={styles.error}>{error} · {t("wholesale_retry")}</Text>
          </Pressable>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No wholesale chats yet.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((r) => (
              <Pressable testID="auto-chats-b23179ba" key={r.id} style={styles.row} onPress={() => router.push(`/chat/${r.id}`)}>
                <Text style={styles.title}>{tr("Chat")} #{r.id}</Text>
                <Text style={styles.meta} numberOfLines={2}>
                  {tr("Buyer")} #{r.buyerId} ↔ {tr("Seller")} #{r.sellerId}
                  {r.lastMessage ? ` · ${r.lastMessage}` : ""}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {!loading && !error && <AdminPager {...pager} />}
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
