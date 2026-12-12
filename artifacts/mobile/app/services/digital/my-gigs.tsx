import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchDigitalListings,
  formatDigitalStartingPrice,
  updateDigitalListing,
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

type FilterKey = "all" | "published" | "draft" | "paused";

function normalizeStatus(raw?: string | null): FilterKey {
  const s = String(raw || "draft").toLowerCase();
  if (s === "published") return "published";
  if (s === "paused" || s === "suspended") return "paused";
  return "draft";
}

function StatusBadge({ status }: { status: FilterKey }) {
  const { t } = useLanguage();
  const label =
    status === "published"
      ? t("services_gigStatusPublished") || "Published"
      : status === "paused"
        ? t("services_gigStatusSuspended") || "Suspended"
        : t("services_draftBadge") || "Draft";
  const tone =
    status === "published"
      ? styles.badgePublished
      : status === "paused"
        ? styles.badgePaused
        : styles.badgeDraft;
  const textTone =
    status === "published"
      ? styles.badgePublishedText
      : status === "paused"
        ? styles.badgePausedText
        : styles.badgeDraftText;
  return (
    <View style={[styles.badge, tone]}>
      <Text style={[styles.badgeText, textTone]}>{label}</Text>
    </View>
  );
}

function GigCard({
  gig,
  favorited,
  onToggleFavorite,
  onOpen,
  onMenu,
}: {
  gig: DigitalListing;
  favorited: boolean;
  onToggleFavorite: () => void;
  onOpen: () => void;
  onMenu: () => void;
}) {
  const { t } = useLanguage();
  const status = normalizeStatus(gig.status);
  const from = formatDigitalStartingPrice(gig);
  const rating = Number(gig.avgRating) || 0;
  const reviews = Number(gig.reviewCount) || 0;

  return (
    <Pressable style={styles.card} onPress={onOpen} testID={`my-gig-card-${gig.id}`}>
      <View style={styles.thumbWrap}>
        {gig.coverImage ? (
          <Image source={{ uri: gig.coverImage }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbFallback]}>
            <Feather name="image" size={28} color={T.muted} />
          </View>
        )}
        <Pressable
          style={styles.heartBtn}
          onPress={(e) => {
            e.stopPropagation?.();
            onToggleFavorite();
          }}
          hitSlop={8}
          testID={`my-gig-fav-${gig.id}`}
        >
          <Feather
            name="heart"
            size={16}
            color={favorited ? T.accent : T.ink}
            style={favorited ? { opacity: 1 } : undefined}
          />
        </Pressable>
      </View>

      <Text style={styles.title} numberOfLines={2}>
        {gig.title}
      </Text>

      <View style={styles.metaRow}>
        <View style={styles.ratingRow}>
          <Text style={styles.star}>★</Text>
          <Text style={styles.ratingText}>
            {reviews > 0 ? `${rating.toFixed(1)} (${reviews})` : "—"}
          </Text>
        </View>
        <View style={styles.priceCol}>
          <Text style={styles.fromLabel}>{t("services_fromPrice") || "From"}</Text>
          <Text style={styles.priceValue}>{from || "—"}</Text>
        </View>
      </View>

      <View style={styles.footerRow}>
        <StatusBadge status={status} />
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.();
            onMenu();
          }}
          hitSlop={10}
          testID={`my-gig-menu-${gig.id}`}
        >
          <Feather name="more-horizontal" size={20} color={T.muted} />
        </Pressable>
      </View>
    </Pressable>
  );
}

export default function MyDigitalGigsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<DigitalListing[]>([]);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [favorites, setFavorites] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      setRows([]);
      setError(null);
      return;
    }
    setError(null);
    try {
      const mine = await fetchDigitalListings({ mine: true, limit: 100 }, { token });
      setRows(mine);
    } catch (e: any) {
      setError(e?.message || t("services_loadError") || "Could not load gigs");
      setRows([]);
    }
  }, [token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const counts = useMemo(() => {
    const c = { all: rows.length, published: 0, draft: 0, paused: 0 };
    for (const r of rows) {
      const s = normalizeStatus(r.status);
      c[s] += 1;
    }
    return c;
  }, [rows]);

  const visible = useMemo(() => {
    if (filter === "all") return rows;
    return rows.filter((r) => normalizeStatus(r.status) === filter);
  }, [rows, filter]);

  const filters: { key: FilterKey; label: string; count: number }[] = [
    { key: "all", label: t("services_gigFilterAll") || "All", count: counts.all },
    {
      key: "published",
      label: t("services_gigStatusPublished") || "Published",
      count: counts.published,
    },
    { key: "draft", label: t("services_draftBadge") || "Draft", count: counts.draft },
    {
      key: "paused",
      label: t("services_gigStatusSuspended") || "Suspended",
      count: counts.paused,
    },
  ];

  async function setStatus(gig: DigitalListing, status: "published" | "draft" | "paused") {
    if (!token) return;
    setBusyId(gig.id);
    try {
      await updateDigitalListing(gig.id, { status }, { token });
      setRows((prev) => prev.map((r) => (r.id === gig.id ? { ...r, status } : r)));
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  function openMenu(gig: DigitalListing) {
    const status = normalizeStatus(gig.status);
    const viewLabel = t("services_viewGig") || "View";
    const suspendLabel = t("services_suspendGig") || "Suspend";
    const publishLabel = t("services_publishGigCta") || "Publish";
    const draftLabel = t("services_moveToDraft") || "Move to draft";
    const cancelLabel = t("common_cancel") || "Cancel";
    const options = [
      viewLabel,
      status === "published" ? suspendLabel : publishLabel,
      status === "draft" ? null : draftLabel,
      cancelLabel,
    ].filter(Boolean) as string[];

    const run = (label: string) => {
      if (label === viewLabel) {
        router.push(`/services/digital/${gig.id}` as any);
        return;
      }
      if (label === suspendLabel) {
        void setStatus(gig, "paused");
        return;
      }
      if (label === publishLabel) {
        void setStatus(gig, "published");
        return;
      }
      if (label === draftLabel) {
        void setStatus(gig, "draft");
      }
    };

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex: options.length - 1,
        },
        (idx) => {
          if (idx == null || idx < 0 || idx >= options.length - 1) return;
          run(options[idx]!);
        },
      );
      return;
    }

    Alert.alert(gig.title, undefined, [
      ...options.slice(0, -1).map((label) => ({
        text: label,
        onPress: () => run(label),
      })),
      { text: t("common_cancel") || "Cancel", style: "cancel" as const },
    ]);
  }

  if (!token) {
    return (
      <ServicesShell title={t("services_myDigitalGigs") || "My gigs"} scroll={false} hideTabs>
        <View style={styles.gate}>
          <Text style={styles.gateTitle}>{t("services_loginToManageGigs") || "Sign in to manage your gigs"}</Text>
          <Pressable
            style={styles.createBtn}
            onPress={() => router.push("/auth/login" as any)}
            testID="my-gigs-login"
          >
            <Text style={styles.createBtnText}>{t("auth_login") || "Log in"}</Text>
          </Pressable>
        </View>
      </ServicesShell>
    );
  }

  return (
    <ServicesShell title={t("services_myDigitalGigs") || "My gigs"} scroll={false} hideTabs>
      <View style={styles.topBar} testID="my-gigs-screen">
        <Pressable
          style={styles.createBtn}
          onPress={() => router.push("/services/digital/sell" as any)}
          testID="my-gigs-create"
        >
          <Feather name="plus" size={16} color={T.white} />
          <Text style={styles.createBtnText}>{t("services_createGig") || "Create a gig"}</Text>
        </Pressable>
      </View>

      <View style={styles.filtersWrap}>
        <FlatList
          horizontal
          data={filters}
          keyExtractor={(item) => item.key}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersPad}
          renderItem={({ item }) => {
            const on = filter === item.key;
            return (
              <Pressable
                style={[styles.filterChip, on && styles.filterChipOn]}
                onPress={() => setFilter(item.key)}
                testID={`my-gigs-filter-${item.key}`}
              >
                <Text style={[styles.filterText, on && styles.filterTextOn]}>
                  {item.label} ({item.count})
                </Text>
              </Pressable>
            );
          }}
        />
      </View>

      {loading ? (
        <ActivityIndicator color={T.accent} style={{ marginTop: 28 }} />
      ) : error ? (
        <View style={styles.gate}>
          <Text style={styles.err}>{error}</Text>
          <Pressable style={styles.retry} onPress={() => void load()} testID="my-gigs-retry">
            <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => String(item.id)}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridPad}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
              tintColor={T.accent}
            />
          }
          ListEmptyComponent={
            <View style={styles.gate}>
              <Feather name="briefcase" size={28} color={T.muted} />
              <Text style={styles.gateTitle}>
                {t("services_noMyGigsYet") || "No gigs in this filter yet."}
              </Text>
              <Pressable
                style={styles.createBtn}
                onPress={() => router.push("/services/digital/sell" as any)}
              >
                <Feather name="plus" size={16} color={T.white} />
                <Text style={styles.createBtnText}>{t("services_createGig") || "Create a gig"}</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.cardSlot}>
              <GigCard
                gig={item}
                favorited={!!favorites[item.id]}
                onToggleFavorite={() =>
                  setFavorites((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                }
                onOpen={() => router.push(`/services/digital/${item.id}` as any)}
                onMenu={() => openMenu(item)}
              />
              {busyId === item.id ? (
                <View style={styles.busyOverlay}>
                  <ActivityIndicator color={T.white} />
                </View>
              ) : null}
            </View>
          )}
        />
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 10,
  },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.green,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  createBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  filtersWrap: { marginBottom: 8 },
  filtersPad: { gap: 8, paddingRight: 8 },
  filterChip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  filterChipOn: { backgroundColor: T.green, borderColor: T.green },
  filterText: { fontSize: 13, fontWeight: "700", color: T.muted },
  filterTextOn: { color: T.white },
  gridPad: { paddingBottom: 40, paddingTop: 4 },
  gridRow: { gap: 12, marginBottom: 12 },
  cardSlot: { flex: 1, position: "relative" },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingBottom: 10,
  },
  thumbWrap: { position: "relative" },
  thumb: { width: "100%", height: 118, backgroundColor: T.blushSoft },
  thumbFallback: { alignItems: "center", justifyContent: "center" },
  heartBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    marginTop: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    fontWeight: "800",
    color: T.ink,
    minHeight: 36,
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    marginTop: 6,
    gap: 6,
  },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
  star: { color: T.accent, fontSize: 12, fontWeight: "900" },
  ratingText: { fontSize: 11, fontWeight: "700", color: T.ink },
  priceCol: { alignItems: "flex-end" },
  fromLabel: { fontSize: 10, color: T.muted, fontWeight: "600" },
  priceValue: { fontSize: 13, fontWeight: "900", color: T.ink },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    marginTop: 10,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: { fontSize: 10, fontWeight: "800" },
  badgePublished: { backgroundColor: "rgba(15,92,58,0.12)" },
  badgePublishedText: { color: T.green },
  badgeDraft: { backgroundColor: "#EEF2F7" },
  badgeDraftText: { color: "#64748B" },
  badgePaused: { backgroundColor: "rgba(249,115,22,0.14)" },
  badgePausedText: { color: T.accent },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,28,20,0.35)",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  gate: { alignItems: "center", padding: 28, gap: 12 },
  gateTitle: { textAlign: "center", color: T.muted, fontSize: 14, fontWeight: "600" },
  err: { color: "#b91c1c", textAlign: "center", fontSize: 13 },
  retry: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: T.white, fontWeight: "800" },
});
