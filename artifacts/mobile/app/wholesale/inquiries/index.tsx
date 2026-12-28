import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchInquiries } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function BuyerInquiriesScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof fetchInquiries>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(false);
    try {
      setRows(await fetchInquiries("buyer", { token }));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const statuses: Record<string, string> = {
    open: t("wholesale_inquiryOpen"),
    quoted: t("wholesale_inquiryQuoted"),
    accepted: t("wholesale_inquiryAccepted"),
    rejected: t("wholesale_inquiryRejected"),
    closed: t("wholesale_inquiryClosed"),
  };

  return (
    <WholesaleGate>
      <WholesaleShell showBack title={t("wholesale_titleMyInquiries")} subtitle={t("wholesale_subtitleMyInquiries")}>
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 32 }} />
        ) : error || rows.length === 0 ? (
          <View style={[styles.card, styles.empty]}>
            <View style={styles.icon}>
              <Feather name={error ? "wifi-off" : "message-circle"} size={28} color={T.forest} />
            </View>
            <Text style={[styles.title, styles.center]}>
              {t(error ? "wholesale_inboxError" : "wholesale_inboxEmpty")}
            </Text>
            {!error && <Text style={[styles.meta, styles.center]}>{t("wholesale_inboxHint")}</Text>}
            <Pressable
              accessibilityRole="button"
              style={styles.action}
              onPress={() => error ? void load() : router.push("/wholesale")}
            >
              <Feather name={error ? "refresh-cw" : "package"} size={16} color={T.white} />
              <Text style={styles.actionText}>{t(error ? "wholesale_retry" : "wholesale.home.viewProducts")}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {rows.map((r) => (
              <Pressable
                testID="auto-index-445840ce"
                accessibilityRole="button"
                key={r.id}
                style={[styles.card, styles.row]}
                onPress={() => {
                  if (r.conversationId) router.push(`/chat/${r.conversationId}`);
                  else if (r.productId) router.push(`/wholesale/products/${r.productId}`);
                  else router.push(`/wholesale/inquiries/${r.id}`);
                }}
              >
                <InquiryThumbnail key={r.productImageUrl} uri={r.productImageUrl} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.title} numberOfLines={2}>{r.productTitle || t("wholesale_titleInquiry")}</Text>
                  <Text style={styles.meta}>
                    {r.qty > 0 && `${t("wholesale_inquiryQty")} ${r.qty} · `}{statuses[r.status] || r.status}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={T.muted} />
              </Pressable>
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

function InquiryThumbnail({ uri }: { uri?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={styles.icon}>
        <Feather name="message-square" size={20} color={T.forest} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={styles.thumbnail}
      contentFit="cover"
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: T.white, borderRadius: 16, borderWidth: 1, borderColor: T.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  empty: { alignItems: "center", paddingVertical: 36, paddingHorizontal: 22, gap: 12, marginTop: 12 },
  thumbnail: { width: 48, height: 48, borderRadius: 10, backgroundColor: T.mint },
  icon: { padding: 12, borderRadius: 32, backgroundColor: T.mint },
  title: { fontSize: 16, fontWeight: "700", color: T.ink },
  center: { textAlign: "center" },
  meta: { fontSize: 14, lineHeight: 21, color: T.muted },
  action: {
    backgroundColor: T.forest, borderRadius: 12, minHeight: 46, paddingHorizontal: 20,
    marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8,
  },
  actionText: { fontWeight: "700", color: T.white, flexShrink: 1 },
});
