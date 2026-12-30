/**
 * Flexa Chat Pro Max — Inbox (Kominike)
 * GET /api/conversations — buyer/seller filters, unread badges, realtime updates.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchConversations,
  formatMessageTime,
  type Conversation,
} from "@/lib/chatApi";
import {
  getChatSocket,
  onConvUpdate,
  onNewMessage,
  presenceJoin,
} from "@/lib/chatSocket";
import { resolveChatAvatarSource } from "@/lib/messageSystemAvatar";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type RoleFilter = "all" | "buyer" | "seller";

export default function InboxTab() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user, isLoading: authLoading } = useAuth();
  const { t } = useLanguage();
  const [rows, setRows] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<RoleFilter>("all");

  const load = useCallback(
    async (mode: "initial" | "refresh" | "silent" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      else if (mode === "initial") setError(null);
      try {
        const data = await fetchConversations({ token });
        setRows(data);
        setError(null);
      } catch (e) {
        if (mode !== "silent") {
          setError(e instanceof Error ? e.message : t("inbox_loadFailed"));
        }
        setRows((prev) => prev ?? []);
      } finally {
        setRefreshing(false);
      }
    },
    [token, t],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (!token) return;
      void load("initial");
      if (user?.id) presenceJoin(user.id);
      getChatSocket().connect();

      const offMsg = onNewMessage(() => {
        void load("silent");
      });
      const offConv = onConvUpdate(() => {
        void load("silent");
      });
      const poll = setInterval(() => {
        void load("silent");
      }, 20000);

      return () => {
        offMsg();
        offConv();
        clearInterval(poll);
      };
    }, [authLoading, token, user?.id, router, load]),
  );

  const filtered = useMemo(() => {
    if (!rows) return null;
    if (filter === "all") return rows;
    return rows.filter((c) => c.myRole === filter);
  }, [rows, filter]);

  const totalUnread = useMemo(
    () => (rows ?? []).reduce((s, c) => s + (c.unreadCount || 0), 0),
    [rows],
  );

  const inboxStats = useMemo(() => {
    const list = rows ?? [];
    const buying = list.filter((c) => c.myRole === "buyer").length;
    const selling = list.filter((c) => c.myRole === "seller").length;
    return {
      total: list.length,
      unread: totalUnread,
      buying,
      selling,
    };
  }, [rows, totalUnread]);

  const renderItem = ({ item }: { item: Conversation }) => {
    const unread = (item.unreadCount || 0) > 0;
    return (
      <Pressable
        testID="auto-inbox-fb90f5d0"
        style={[styles.row, unread && styles.rowUnread]}
        onPress={() => router.push(`/chat/${item.id}`)}
      >
        <View style={[styles.avatarRing, unread && styles.avatarRingUnread]}>
          {(() => {
            const avatarSrc = resolveChatAvatarSource(item);
            const listingUri = item.listingImage
              ? resolveMediaUrl(item.listingImage) || item.listingImage
              : null;
            const source = avatarSrc || (listingUri ? { uri: listingUri } : null);
            return source ? (
              <Image source={source} style={styles.avatar} contentFit="cover" />
            ) : (
              <View style={[styles.avatar, styles.avatarEmpty]}>
                <Feather name="user" size={20} color={FOREST_DARK} />
              </View>
            );
          })()}
        </View>
        <View style={styles.meta}>
          <View style={styles.topLine}>
            <Text style={[styles.name, unread && styles.nameUnread]} numberOfLines={1}>
              {item.otherUserName || t("inbox_chatFallback")}
            </Text>
            <Text style={styles.time}>{formatMessageTime(item.lastMessageAt)}</Text>
          </View>
          <Text style={styles.listing} numberOfLines={1}>
            {item.listingTitle}
          </Text>
          <Text style={[styles.preview, unread && styles.previewUnread]} numberOfLines={1}>
            {item.lastMessage || t("inbox_noMessages")}
          </Text>
        </View>
        {unread ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {item.unreadCount > 99 ? "99+" : String(item.unreadCount)}
            </Text>
          </View>
        ) : (
          <Feather name="chevron-right" size={18} color="#CBD5E1" />
        )}
      </Pressable>
    );
  };

  const listHeader = (
    <View style={styles.listHeader}>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.hero, { paddingTop: insets.top + 12 }]}
      >
        <View style={styles.heroTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>{t("inbox_title")}</Text>
            <Text style={styles.heroSubtitle}>{t("inbox_subtitle")}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Notifications")}
            hitSlop={3}
            testID="auto-inbox-021aeb3c"
            style={styles.notifBtn}
            onPress={() => router.push("/notifications")}
          >
            <Feather name="bell" size={18} color={FOREST_DARK} />
          </Pressable>
        </View>

        {rows !== null ? (
          <View style={styles.statsRow}>
            {(
              [
                ["unread", inboxStats.unread, t("inbox_unread"), "message-circle"] as const,
                ["all", inboxStats.total, t("inbox_threads"), "layers"] as const,
                ["buyer", inboxStats.buying, t("inbox_buying"), "shopping-cart"] as const,
                ["seller", inboxStats.selling, t("inbox_selling"), "tag"] as const,
              ]
            ).map(([key, value, label, icon]) => {
              const on =
                (key === "all" && filter === "all") ||
                (key === "buyer" && filter === "buyer") ||
                (key === "seller" && filter === "seller");
              return (
                <Pressable
                  key={key}
                  testID="auto-inbox-stat-chip"
                  onPress={() => {
                    if (key === "unread" || key === "all") setFilter("all");
                    else setFilter(key);
                  }}
                  style={[styles.statChip, on && styles.statChipOn]}
                >
                  <Feather name={icon} size={12} color="#fff" />
                  <Text style={styles.statChipText}>
                    {value} {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </LinearGradient>

      <View style={styles.filters}>
        {(
          [
            ["all", t("inbox_all")],
            ["buyer", t("inbox_buying")],
            ["seller", t("inbox_selling")],
          ] as const
        ).map(([key, label]) => (
          <Pressable
            testID="auto-inbox-0f00e0a8"
            key={key}
            style={[styles.chip, filter === key && styles.chipOn]}
            onPress={() => setFilter(key)}
          >
            <Text style={[styles.chipText, filter === key && styles.chipTextOn]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <View style={styles.errCard}>
          <Feather name="alert-circle" size={16} color="#DC2626" />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.root}>
      {rows === null && !error ? (
        <View style={[styles.loadingWrap, { paddingTop: insets.top + 48 }]}>
          <ActivityIndicator color={FOREST} />
        </View>
      ) : (
        <FlatList
          data={filtered ?? []}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          ListHeaderComponent={listHeader}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Feather name="message-circle" size={32} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>{t("inbox_emptyTitle")}</Text>
              <Text style={styles.emptyBody}>
                {t("inbox_emptyBody")}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  loadingWrap: { flex: 1, alignItems: "center" },
  listHeader: { marginHorizontal: -16 },
  hero: {
    marginHorizontal: 0,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderRadius: 0,
    marginBottom: 12,
  },
  heroTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  heroTitle: {
    fontSize: 28,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.5,
    lineHeight: 32,
  },
  heroSubtitle: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: "500",
    color: "rgba(255,255,255,0.82)",
  },
  notifBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
    flexWrap: "wrap",
  },
  statChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statChipOn: {
    backgroundColor: "rgba(255,255,255,0.18)",
    borderColor: "rgba(255,255,255,0.95)",
  },
  statChipText: { color: "#fff", fontWeight: "700", fontSize: 12 },
  filters: { flexDirection: "row", gap: 8, marginBottom: 12, paddingHorizontal: 16 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  chipOn: { backgroundColor: FOREST, borderColor: FOREST },
  chipText: { fontWeight: "700", color: "#64748B", fontSize: 13 },
  chipTextOn: { color: "#FFFFFF" },
  errCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  error: { flex: 1, color: "#DC2626", fontWeight: "600", fontSize: 13 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOpacity: 0.03,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  rowUnread: { borderColor: "#A7F3D0", backgroundColor: MINT },
  avatarRing: {
    borderRadius: 26,
    padding: 2,
    borderWidth: 2,
    borderColor: "transparent",
  },
  avatarRingUnread: { borderColor: ORANGE },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarEmpty: {
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  meta: { flex: 1, minWidth: 0 },
  topLine: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: "700", color: "#0F172A" },
  nameUnread: { fontWeight: "800", color: FOREST_DARK },
  time: { fontSize: 11, color: "#94A3B8", fontWeight: "600" },
  listing: { fontSize: 12, color: FOREST, fontWeight: "700", marginTop: 3 },
  preview: { fontSize: 13, color: "#64748B", marginTop: 2 },
  previewUnread: { color: "#0F172A", fontWeight: "600" },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: FOREST,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  badgeText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  empty: { alignItems: "center", paddingTop: 48, paddingHorizontal: 24, gap: 8 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A", marginTop: 8 },
  emptyBody: { textAlign: "center", color: "#94A3B8", lineHeight: 20 },
});