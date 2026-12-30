/**
 * My Videos — Active / Under Review / Rejected / Expired
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import {
  campaignTab,
  cancelBoosterCampaign,
  fetchBoosterCampaigns,
  type BoosterCampaign,
  type MyVideosTab,
} from "@/lib/boostApi";
import { formatDuration } from "@/lib/videosApi";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const TABS: { id: MyVideosTab; label: string }[] = [
  { id: "active", label: "Active" },
  { id: "under_review", label: "Under Review" },
  { id: "rejected", label: "Rejected" },
  { id: "expired", label: "Expired" },
];

const STATUS_LABEL: Record<MyVideosTab, string> = {
  active: "Active",
  under_review: "Under Review",
  rejected: "Rejected",
  expired: "Expired",
};

const TAB_STATUS_STYLE: Record<MyVideosTab, { bg: string; fg: string }> = {
  active: { bg: MINT, fg: FOREST_DARK },
  under_review: { bg: "#DBEAFE", fg: "#1D4ED8" },
  rejected: { bg: "#FEE2E2", fg: "#B91C1C" },
  expired: { bg: "#F1F5F9", fg: "#475569" },
};

export default function MyVideosScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, isLoading: authLoading } = useAuth();
  const [tab, setTab] = useState<MyVideosTab>("active");
  const [rows, setRows] = useState<BoosterCampaign[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await fetchBoosterCampaigns({ token });
      setRows(data);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not load videos"));
      setRows((p) => p ?? []);
    } finally {
      setRefreshing(false);
    }
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      void load();
    }, [authLoading, token, load, router]),
  );

  const tabCounts = useMemo(() => {
    const counts: Record<MyVideosTab, number> = {
      active: 0,
      under_review: 0,
      rejected: 0,
      expired: 0,
    };
    for (const c of rows ?? []) {
      const t = campaignTab(c.status, c.endsAt);
      if (!t || t === "draft") continue;
      counts[t] += 1;
    }
    return counts;
  }, [rows]);

  const filtered = useMemo(() => {
    const list = rows ?? [];
    return list.filter((c) => {
      const t = campaignTab(c.status, c.endsAt);
      if (!t || t === "draft") return false;
      return t === tab;
    });
  }, [rows, tab]);

  const openMenu = (item: BoosterCampaign) => {
    const actions: { label: string; onPress: () => void; destructive?: boolean }[] = [
      {
        label: tr("Open video"),
        onPress: () =>
          router.push({
            pathname: "/videos/watch",
            params: {
              id: String(item.listingId),
              videoUrl: item.boostVideoUrl || "",
              title: item.title,
              thumb: item.thumbnail || "",
              autoplay: "1",
            },
          } as any),
      },
      {
        label: tr("View analytics"),
        onPress: () => router.push("/boost-analytics" as any),
      },
      {
        label: tr("Drafts"),
        onPress: () => router.push("/my-drafts" as any),
      },
    ];
    if (tab === "expired" || item.canRenew) {
      actions.unshift({
        label: t("pvRenewBoost") || "Renew Boost",
        onPress: () =>
          router.push({
            pathname: "/boost-renew",
            params: {
              boostId: String(item.boostId),
              listingId: String(item.listingId),
            },
          } as any),
      });
      actions.splice(1, 0, {
        label: t("promoCampaign") || "View campaign",
        onPress: () =>
          router.push({
            pathname: "/boost-analytics",
            params: {
              boostId: String(item.boostId),
              listingId: String(item.listingId),
            },
          } as any),
      });
    }
    if (tab === "active") {
      actions.push({
        label: tr("Cancel campaign"),
        destructive: true,
        onPress: () => {
          Alert.alert(tr("Cancel campaign?"), tr("This stops delivery for this boost."), [
            { text: tr("Keep"), style: "cancel" },
            {
              text: tr("Cancel"),
              style: "destructive",
              onPress: () => {
                if (!token) return;
                void cancelBoosterCampaign(item.boostId, { token })
                  .then(() => load())
                  .catch((e) =>
                    Alert.alert(tr("Cancel failed"), e instanceof Error ? e.message : tr("Try again")),
                  );
              },
            },
          ]);
        },
      });
    }

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [...actions.map((a) => a.label), tr("Close")],
          cancelButtonIndex: actions.length,
          destructiveButtonIndex: actions.findIndex((a) => a.destructive),
        },
        (idx) => {
          if (idx < actions.length) actions[idx].onPress();
        },
      );
    } else {
      Alert.alert(
        item.title,
        undefined,
        [
          ...actions.map((a) => ({
            text: a.label,
            style: a.destructive ? ("destructive" as const) : ("default" as const),
            onPress: a.onPress,
          })),
          { text: tr("Close"), style: "cancel" },
        ],
      );
    }
  };

  const statusChip = TAB_STATUS_STYLE[tab];

  const listHeader = (
    <View>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.hero, { paddingTop: insets.top + 8 }]}
      >
        <View style={styles.heroNav}>
          <Pressable
            hitSlop={4}
            testID="auto-my-videos-7a59fd7b"
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/videos"))}
            style={styles.iconBtn}
            accessibilityLabel={tr("Go back")}
          >
            <Feather name="arrow-left" size={20} color="#FFFFFF" />
          </Pressable>
          <View style={styles.brandRow}>
            <Feather name="video" size={16} color="#FFFFFF" />
            <Text style={styles.brand}>{tr("My Videos")}</Text>
          </View>
          <View style={{ width: 40 }} />
        </View>
        <Text style={styles.heroEyebrow}>{tr("Boost campaigns")}</Text>
        <Text style={styles.heroTitle}>{tr("Video storefront")}</Text>
        <Text style={styles.heroSub}>
          {t("promoTrack")}
        </Text>
      </LinearGradient>

      <View style={styles.statsGrid}>
        {TABS.map((t) => (
          <View key={t.id} style={styles.statTile}>
            <Text style={styles.statValue}>{rows ? tabCounts[t.id] : "—"}</Text>
            <Text style={styles.statLabel}>{tr(t.label)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.tabRow}>
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              hitSlop={8}
              style={[styles.tab, active && styles.tabActive]}
              testID={`my-videos-tab-${t.id}`}
            >
              <Text
                style={[styles.tabText, active && styles.tabTextActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {tr(t.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const renderItem = ({ item }: { item: BoosterCampaign }) => {
    const thumb = resolveMediaUrl(item.thumbnail || item.posterUrl) || item.thumbnail || item.posterUrl;
    const dur = formatDuration(item.durationSec);
    const showRenew = tab === "expired" || !!item.canRenew;
    return (
      <View style={styles.card} testID={`my-video-${item.boostId}`}>
        <Pressable
          testID="auto-my-videos-4510e797"
          style={styles.cardMain}
          onPress={() => openMenu(item)}
          accessibilityLabel={item.title}
        >
          <View style={styles.thumbWrap}>
            {thumb ? (
              <Image
                source={{
                  uri: thumb,
                  headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                }}
                style={styles.thumb}
                contentFit="cover"
              />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]}>
                <Feather name="film" size={22} color={FOREST} />
              </View>
            )}
            <LinearGradient
              colors={["transparent", "rgba(0,0,0,0.55)"]}
              style={styles.thumbGradient}
            />
            <View style={styles.playOverlay}>
              <View style={styles.playCircle}>
                <Feather name="play" size={14} color="#fff" />
              </View>
            </View>
            {!!dur && (
              <View style={styles.durBadge}>
                <Text style={styles.durText}>{dur}</Text>
              </View>
            )}
          </View>
          <View style={styles.meta}>
            <View style={styles.metaTop}>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("More options")}
                onPress={() => openMenu(item)}
                hitSlop={12}
                style={styles.moreBtn}
                testID={`my-video-menu-${item.boostId}`}
              >
                <Feather name="more-vertical" size={18} color="#64748B" />
              </Pressable>
            </View>
            <View style={[styles.statusPill, { backgroundColor: statusChip.bg }]}>
              <Text style={[styles.statusText, { color: statusChip.fg }]}>
                {tr(STATUS_LABEL[tab])}
              </Text>
            </View>
            {showRenew ? (
              <View style={styles.actionRow}>
                <Pressable
                  style={styles.renewBtn}
                  onPress={() =>
                    router.push({
                      pathname: "/boost-renew",
                      params: {
                        boostId: String(item.boostId),
                        listingId: String(item.listingId),
                      },
                    } as any)
                  }
                  testID={`renew-boost-campaign-${item.boostId}`}
                >
                  <Feather name="refresh-cw" size={14} color="#fff" />
                  <Text style={styles.renewText}>{t("pvRenewBoost") || "Renew Boost"}</Text>
                </Pressable>
                <Pressable
                  style={styles.viewBtn}
                  onPress={() =>
                    router.push({
                      pathname: "/boost-analytics",
                      params: {
                        boostId: String(item.boostId),
                        listingId: String(item.listingId),
                      },
                    } as any)
                  }
                  testID={`view-boost-campaign-${item.boostId}`}
                >
                  <Feather name="bar-chart-2" size={14} color={FOREST_DARK} />
                  <Text style={styles.viewText}>{t("promoCampaign")}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {rows === null && !error ? (
        <View style={[styles.center, { paddingTop: insets.top }]}>
          <ActivityIndicator color={FOREST} />
          <Text style={styles.loadingHint}>{tr("Loading campaigns…")}</Text>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.boostId)}
          renderItem={renderItem}
          ListHeaderComponent={listHeader}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
              tintColor={FOREST}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="video" size={26} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>
                {error ? tr("Could not load videos") : tr("No campaigns here")}
              </Text>
              <Text style={styles.emptySub}>
                {error || tr("Create a boost from a listing to promote it with video.")}
              </Text>
            </View>
          }
          ListFooterComponent={
            <Pressable
              testID="auto-my-videos-41301d29"
              style={styles.draftsLink}
              onPress={() => router.push("/my-drafts" as any)}
            >
              <View style={styles.draftsIcon}>
                <Feather name="file-text" size={16} color={FOREST} />
              </View>
              <Text style={styles.draftsText}>{tr("Open saved drafts")}</Text>
              <Feather name="chevron-right" size={16} color={FOREST} />
            </Pressable>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    marginHorizontal: -12,
    marginTop: -4,
    paddingHorizontal: 16,
    paddingBottom: 18,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroNav: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  brand: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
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
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
    marginBottom: 12,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  statValue: { fontSize: 20, fontWeight: "900", color: FOREST_DARK },
  statLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#64748B",
    marginTop: 2,
    textAlign: "center",
  },
  tabRow: {
    flexDirection: "row",
    gap: 6,
    paddingBottom: 12,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    backgroundColor: FOREST_DARK,
    borderColor: FOREST_DARK,
  },
  tabText: { fontSize: 10, fontWeight: "800", color: FOREST_DARK, textAlign: "center" },
  tabTextActive: { color: "#FFFFFF" },
  list: { paddingHorizontal: 12, paddingTop: 4 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    marginBottom: 12,
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardMain: { flexDirection: "row", padding: 12, gap: 12 },
  thumbWrap: {
    width: 80,
    height: 80,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: FOREST_DARK,
  },
  thumb: { width: "100%", height: "100%" },
  thumbEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: MINT },
  thumbGradient: { ...StyleSheet.absoluteFillObject },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  playCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  durBadge: {
    position: "absolute",
    right: 4,
    bottom: 4,
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  durText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  meta: { flex: 1, minWidth: 0 },
  metaTop: { flexDirection: "row", alignItems: "flex-start" },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: "800", color: "#0F172A" },
  moreBtn: { padding: 4 },
  statusPill: {
    alignSelf: "flex-start",
    marginTop: 6,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusText: { fontSize: 10, fontWeight: "800" },
  actionRow: { marginTop: 10, gap: 8 },
  viewBtn: {
    backgroundColor: "#FFF7ED",
    borderRadius: 12,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#FED7AA",
  },
  viewText: { color: FOREST_DARK, fontSize: 13, fontWeight: "800" },
  renewBtn: {
    backgroundColor: ORANGE,
    borderRadius: 12,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  renewText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingHint: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  emptyCard: {
    marginTop: 16,
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 24,
    alignItems: "center",
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A", textAlign: "center" },
  emptySub: {
    marginTop: 8,
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
    lineHeight: 18,
  },
  draftsLink: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  draftsIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
  },
  draftsText: { color: FOREST_DARK, fontWeight: "800", fontSize: 13 },
});