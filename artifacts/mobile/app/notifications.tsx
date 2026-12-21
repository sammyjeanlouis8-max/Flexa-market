/**
 * Native Notification Center — real /api/notifications only (no fake rows).
 * FCM push delivery is prepared separately; this screen is the in-app inbox.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationNativeHref,
  notificationTitle,
  type AppNotification,
} from "@/lib/notificationsApi";
import { formatDate } from "@/lib/orderUi";
import { getPushPrepStatus } from "@/lib/pushPrep";
import { openInAppNotification } from "@/lib/notificationNavigationService";

const FOREST = colors.flexaGreen;
const FOREST_DEEP = "#105D33";
const MINT = colors.flexaEmeraldLight;
const ORANGE = colors.flexaOrange;

const TYPE_GROUP_ORDER = [
  "Messages",
  "Offers",
  "Orders & delivery",
  "Social",
  "Updates",
] as const;

function typeGroupLabel(type: string): (typeof TYPE_GROUP_ORDER)[number] | "Updates" {
  if (type === "message") return "Messages";
  if (type.includes("offer")) return "Offers";
  if (
    [
      "purchase",
      "new_order",
      "order_confirmed",
      "order_shipped",
      "shipment_shipped",
      "shipment_in_transit",
      "order_delivered",
      "shipment_delivered",
      "delivery_delivered",
      "delivery_pin",
      "driver_assigned",
    ].includes(type)
  ) {
    return "Orders & delivery";
  }
  if (type === "like" || type === "comment") return "Social";
  return "Updates";
}

function typeIcon(type: string): keyof typeof Feather.glyphMap {
  const g = typeGroupLabel(type);
  if (g === "Messages") return "message-circle";
  if (g === "Offers") return "tag";
  if (g === "Orders & delivery") return "package";
  if (g === "Social") return "heart";
  return "bell";
}

function sortByNewest(a: AppNotification, b: AppNotification) {
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

function buildSections(items: AppNotification[]) {
  const unread = items.filter((n) => !n.isRead).sort(sortByNewest);
  const read = items.filter((n) => n.isRead);
  const sections: { title: string; data: AppNotification[] }[] = [];

  if (unread.length) {
    sections.push({ title: `Unread · ${unread.length}`, data: unread });
  }

  const groups = new Map<string, AppNotification[]>();
  for (const n of read) {
    const key = typeGroupLabel(n.type);
    const list = groups.get(key) ?? [];
    list.push(n);
    groups.set(key, list);
  }
  for (const key of TYPE_GROUP_ORDER) {
    const data = groups.get(key);
    if (data?.length) {
      sections.push({ title: key, data: data.sort(sortByNewest) });
      groups.delete(key);
    }
  }
  for (const [title, data] of groups) {
    if (data.length) sections.push({ title, data: data.sort(sortByNewest) });
  }
  return sections;
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const pushStatus = getPushPrepStatus();

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const rows = await fetchNotifications({ token });
        setItems(rows);
        setError(null);
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Could not load notifications",
        );
      } finally {
        setRefreshing(false);
      }
    },
    [token],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token) void load("initial");
    }, [authLoading, token, router, load]),
  );

  const onOpen = async (n: AppNotification) => {
    if (token && !n.isRead) {
      void markNotificationRead(n.id, { token });
      setItems((prev) =>
        (prev ?? []).map((x) =>
          x.id === n.id ? { ...x, isRead: true } : x,
        ),
      );
    }
    if (token) {
      const result = await openInAppNotification({ router, token, notification: n });
      if (result.status === "navigated" || result.status === "error" || result.status === "login_required") {
        return;
      }
    }
    const href = notificationNativeHref(n);
    if (href && href !== "/") router.push(href as any);
    else router.push("/notifications");
  };

  const onMarkAll = async () => {
    if (!token) return;
    await markAllNotificationsRead({ token });
    setItems((prev) => (prev ?? []).map((x) => ({ ...x, isRead: true })));
  };

  const unread = (items ?? []).filter((n) => !n.isRead).length;
  const sections = useMemo(() => buildSections(items ?? []), [items]);

  const renderItem = ({ item }: { item: AppNotification }) => (
    <Pressable
      testID="auto-notifications-e580ba07"
      style={[styles.card, !item.isRead && styles.cardUnread]}
      onPress={() => onOpen(item)}
    >
      <View style={styles.cardAccent} />
      {item.listingImage ? (
        <Image
          source={{ uri: item.listingImage }}
          style={styles.thumb}
          contentFit="cover"
        />
      ) : (
        <View style={[styles.thumb, styles.thumbEmpty]}>
          <Feather
            name={typeIcon(item.type)}
            size={18}
            color={FOREST}
          />
        </View>
      )}
      <View style={styles.meta}>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2}>
            {notificationTitle(item)}
          </Text>
          {!item.isRead ? <View style={styles.dot} /> : null}
        </View>
        <Text style={styles.sub} numberOfLines={1}>
          {item.actorName}
          {item.listingTitle ? ` · ${item.listingTitle}` : ""}
        </Text>
        <Text style={styles.time}>{formatDate(item.createdAt)}</Text>
      </View>
      <Feather name="chevron-right" size={16} color="#94A3B8" />
    </Pressable>
  );

  const listHeader = (
    <View style={styles.hero}>
      <Text style={styles.heroEyebrow}>Inbox</Text>
      <Text style={styles.heroTitle}>Notifications</Text>
      <Text style={styles.heroSub}>
        Order updates, Kominike messages, and account alerts from your Flexa account.
      </Text>
      <View style={styles.heroStats}>
        <View style={styles.heroStat}>
          <Text style={styles.heroStatValue}>{items?.length ?? "—"}</Text>
          <Text style={styles.heroStatLabel}>Total</Text>
        </View>
        <View style={styles.heroStat}>
          <Text style={styles.heroStatValue}>{unread}</Text>
          <Text style={styles.heroStatLabel}>Unread</Text>
        </View>
      </View>
      <View style={styles.pushNote}>
        <Feather name="info" size={12} color={FOREST_DEEP} />
        <Text style={styles.pushNoteText}>
          Push prep:{" "}
          {pushStatus.tokenRegistered
            ? "token registered this session"
            : pushStatus.registrationAttempted
              ? pushStatus.lastError || "token not registered yet"
              : "registers after sign-in"}
          . Real API only — no simulated events.
        </Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader
        title="Notifications"
        showBrand={false}
        showBack
        showCart={false}
        showBell={false}
        rightExtra={
          unread > 0 ? (
            <Pressable
              testID="auto-notifications-b1c263b7"
              onPress={() => void onMarkAll()}
              hitSlop={8}
              style={styles.markAllBtn}
            >
              <Text style={styles.markAll}>Read all</Text>
            </Pressable>
          ) : undefined
        }
      />

      {authLoading || (token && items === null && !error) ? (
        <ActivityIndicator color={ORANGE} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.emptyCard}>
          <Feather name="alert-circle" size={36} color="#B91C1C" />
          <Text style={styles.error}>{error}</Text>
          <Pressable
            testID="auto-notifications-79fee1f9"
            style={styles.ctaPrimary}
            onPress={() => load("initial")}
          >
            <Text style={styles.ctaPrimaryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          renderSectionHeader={({ section: { title } }) => (
            <Text style={styles.sectionTitle}>{title}</Text>
          )}
          stickySectionHeadersEnabled={false}
          ListHeaderComponent={listHeader}
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingBottom: insets.bottom + 24,
            flexGrow: 1,
          }}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          SectionSeparatorComponent={() => <View style={{ height: 4 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load("refresh")}
              tintColor={FOREST}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="bell" size={28} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>No notifications</Text>
              <Text style={styles.emptySub}>
                Order updates, Kominike messages, and account alerts appear here
                when the backend creates them.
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
  markAllBtn: { paddingHorizontal: 4, paddingVertical: 6 },
  markAll: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  hero: {
    marginTop: 4,
    marginBottom: 14,
    borderRadius: 20,
    padding: 16,
    backgroundColor: FOREST,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  heroTitle: { fontSize: 22, fontWeight: "900", color: "#FFFFFF", marginTop: 4 },
  heroSub: {
    fontSize: 13,
    color: "rgba(255,255,255,0.88)",
    marginTop: 6,
    lineHeight: 18,
  },
  heroStats: { flexDirection: "row", gap: 10, marginTop: 14 },
  heroStat: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  heroStatValue: { fontSize: 20, fontWeight: "900", color: "#FFFFFF" },
  heroStatLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.85)",
    marginTop: 2,
  },
  pushNote: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: 12,
    backgroundColor: MINT,
    borderRadius: 14,
    padding: 10,
  },
  pushNoteText: {
    flex: 1,
    fontSize: 11,
    color: FOREST_DEEP,
    lineHeight: 15,
    fontWeight: "600",
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: FOREST_DEEP,
    marginTop: 8,
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
  },
  cardUnread: {
    borderColor: "#FDBA74",
    backgroundColor: "#FFFBF5",
  },
  cardAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: FOREST,
  },
  thumb: { width: 52, height: 52, borderRadius: 14, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  meta: { flex: 1, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  title: { flex: 1, fontSize: 14, fontWeight: "800", color: "#0F172A" },
  sub: { fontSize: 12, color: "#64748B" },
  time: { fontSize: 11, color: "#94A3B8", marginTop: 2 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: ORANGE,
    marginTop: 4,
  },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
    minHeight: 260,
    marginTop: 8,
    borderRadius: 20,
    backgroundColor: MINT,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  emptyTitle: { fontSize: 17, fontWeight: "800", color: "#0F172A" },
  emptySub: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
    lineHeight: 20,
  },
  error: { color: "#B91C1C", fontWeight: "700", textAlign: "center" },
  ctaPrimary: {
    marginTop: 8,
    backgroundColor: FOREST,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  ctaPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
});