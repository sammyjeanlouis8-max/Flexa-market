/**
 * Native My Listings — GET /api/users/:id/listings + edit/delete.
 * Also surfaces unpublished local Sell drafts (offline-first).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { formatMoney } from "@/lib/orderUi";
import {
  deleteListing,
  fetchSellerListings,
  setListingVisibility,
  type SellerListing,
} from "@/lib/sellerListingsApi";
import { CATALOG_LIST_VIRTUALIZATION } from "@/lib/listVirtualization";
import { useLanguage } from "@/context/LanguageContext";
import {
  computeDraftCompletion,
  createSellDraft,
  deleteSellDraft,
  listSellDrafts,
  setActiveSellDraft,
  type SellDraftRecord,
} from "@/lib/sellDraftStore";

const FOREST = colors.flexaGreen;
const FOREST_DEEP = "#105D33";
const MINT = colors.flexaEmeraldLight;
const ORANGE = colors.flexaOrange;

function listingKpis(rows: SellerListing[]) {
  let active = 0;
  let sold = 0;
  let draft = 0;
  for (const item of rows) {
    const life = (item.lifecycleStatus ?? "").toLowerCase();
    if (item.status === "sold") {
      sold += 1;
      continue;
    }
    if (life === "draft" || item.moderationStatus === "pending") {
      draft += 1;
      continue;
    }
    if (item.status !== "removed" && life !== "suspended") {
      active += 1;
    }
  }
  return { active, sold, draft, total: rows.length };
}

function statusChip(
  item: SellerListing,
  t: (key: string) => string,
): { label: string; bg: string; color: string } {
  if (item.lifecycleStatus === "suspended") {
    return { label: t("listings_statusSuspended") || "Suspended", bg: "#FEE2E2", color: "#B91C1C" };
  }
  if (item.status === "removed") {
    return { label: t("listings_statusHidden") || "Hidden", bg: "#F1F5F9", color: "#475569" };
  }
  if (item.status === "sold") {
    return { label: t("listings_statusOutOfStock") || "Out of stock", bg: "#FEF3C7", color: "#B45309" };
  }
  if (item.moderationStatus === "pending") {
    return {
      label: t("listings_statusUnderReview") || "Under review",
      bg: "#DBEAFE",
      color: "#1D4ED8",
    };
  }
  if (item.moderationStatus === "rejected") {
    return { label: t("listings_statusRejected") || "Rejected", bg: "#FEE2E2", color: "#B91C1C" };
  }
  if ((item.lifecycleStatus ?? "").toLowerCase() === "draft") {
    return { label: t("listings_statusDraft") || "Draft", bg: "#F1F5F9", color: "#475569" };
  }
  return { label: t("listings_statusPublished") || "Published", bg: MINT, color: FOREST_DEEP };
}

export default function MyListingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<SellerListing[] | null>(null);
  const [localDrafts, setLocalDrafts] = useState<SellDraftRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadLocalDrafts = useCallback(async () => {
    if (!user?.id) {
      setLocalDrafts([]);
      return;
    }
    try {
      setLocalDrafts(await listSellDrafts(user.id));
    } catch {
      setLocalDrafts([]);
    }
  }, [user?.id]);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token || !user) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const data = await fetchSellerListings(user.id, { token });
        setRows(data);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load listings");
        setRows((prev) => prev ?? []);
      } finally {
        await loadLocalDrafts();
        setRefreshing(false);
      }
    },
    [token, user, loadLocalDrafts],
  );

  useFocusEffect(
    useCallback(() => {
      if (!authLoading && !token) {
        router.replace("/auth/login");
        return;
      }
      if (token && user) void load("initial");
    }, [authLoading, token, user, router, load]),
  );

  const kpis = useMemo(() => (rows ? listingKpis(rows) : null), [rows]);

  const onDelete = (item: SellerListing) => {
    Alert.alert("Delete listing?", item.title, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (!token) return;
          try {
            await deleteListing(item.id, { token });
            setRows((prev) => (prev ?? []).filter((x) => x.id !== item.id));
          } catch (e) {
            Alert.alert("Delete failed", e instanceof Error ? e.message : "Try again");
          }
        },
      },
    ]);
  };

  const onToggleVisibility = async (item: SellerListing) => {
    if (!token) return;
    try {
      const updated = await setListingVisibility(item.id, item.status === "removed", { token });
      setRows((prev) => (prev ?? []).map((row) => (row.id === item.id ? { ...row, ...updated } : row)));
    } catch (e) {
      Alert.alert("Visibility", e instanceof Error ? e.message : "Could not update listing visibility");
    }
  };

  const currencyFallback = () => {
    if (user?.country === "Haiti") return "HTG";
    if (user?.country === "Dominican Republic") return "DOP";
    return "USD";
  };

  const renderItem = ({ item }: { item: SellerListing }) => {
    const img = item.images?.[0];
    const currency = item.currency || currencyFallback();
    const chip = statusChip(item, t);
    return (
      <View style={styles.card}>
        <View style={styles.cardAccent} />
        <Pressable
          testID="auto-my-listings-a0389d60"
          style={styles.cardMain}
          onPress={() => router.push(`/listing/${item.id}`)}
        >
          {img ? (
            <Image source={{ uri: img }} style={styles.thumb} contentFit="cover" />
          ) : (
            <View style={[styles.thumb, styles.thumbEmpty]}>
              <Feather name="image" size={20} color={FOREST} />
            </View>
          )}
          <View style={styles.meta}>
            <Text style={styles.title} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.price}>
              {formatMoney(Number(item.price), currency)}
            </Text>
            <View style={styles.metaRow}>
              <View style={[styles.statusBadge, { backgroundColor: chip.bg }]}>
                <Text style={[styles.statusBadgeText, { color: chip.color }]}>{chip.label}</Text>
              </View>
              <Text style={styles.statsText}>
                {item.viewCount ?? 0} views · {item.favoriteCount ?? 0} saves
              </Text>
            </View>
          </View>
          <Feather name="chevron-right" size={18} color="#94A3B8" />
        </Pressable>
        <View style={styles.actions}>
          <Pressable
            testID="auto-my-listings-497e6657"
            style={styles.actionBtn}
            onPress={() => router.push(`/listing/${item.id}`)}
          >
            <Feather name="eye" size={16} color={FOREST} />
            <Text style={styles.actionText}>View</Text>
          </Pressable>
          <Pressable
            testID="auto-my-listings-f8da2c65"
            style={styles.actionBtn}
            onPress={() => router.push(`/sell-edit/${item.id}`)}
          >
            <Feather name="edit-2" size={16} color={FOREST} />
            <Text style={styles.actionText}>Edit</Text>
          </Pressable>
          <Pressable
            testID="auto-my-listings-f4fa0c9f"
            style={styles.actionBtn}
            onPress={() => router.push({ pathname: "/boost", params: { listingId: String(item.id) } })}
          >
            <Feather name="zap" size={16} color={ORANGE} />
            <Text style={[styles.actionText, { color: ORANGE }]}>Boost</Text>
          </Pressable>
          <Pressable
            testID="auto-my-listings-97bb138c"
            style={styles.actionBtn}
            onPress={() => void onToggleVisibility(item)}
          >
            <Feather
              name={item.status === "removed" ? "eye" : "eye-off"}
              size={16}
              color={FOREST}
            />
            <Text style={styles.actionText}>{item.status === "removed" ? "Unhide" : "Hide"}</Text>
          </Pressable>
        </View>
        <View style={[styles.actions, styles.actionsSecondRow]}>
          <Pressable
            testID="auto-my-listings-fc2cd785"
            style={styles.actionBtn}
            onPress={() => router.push({ pathname: "/analytics", params: { listingId: String(item.id) } })}
          >
            <Feather name="bar-chart-2" size={16} color={FOREST} />
            <Text style={styles.actionText}>Statistics</Text>
          </Pressable>
          <Pressable
            testID="auto-my-listings-eb100790"
            style={styles.actionBtn}
            onPress={() => onDelete(item)}
          >
            <Feather name="trash-2" size={16} color="#B91C1C" />
            <Text style={[styles.actionText, { color: "#B91C1C" }]}>Delete</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const onContinueDraft = async (draft: SellDraftRecord) => {
    if (!user?.id) return;
    await setActiveSellDraft(user.id, draft.id);
    router.push("/(tabs)/sell" as any);
  };

  const onDeleteDraft = (draft: SellDraftRecord) => {
    Alert.alert(
      t("sell_draftDelete") || "Delete draft",
      t("sell_draftDeleteConfirm") || "Delete this draft permanently?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("sell_draftDelete") || "Delete",
          style: "destructive",
          onPress: async () => {
            if (!user?.id) return;
            await deleteSellDraft(user.id, draft.id);
            await loadLocalDrafts();
          },
        },
      ],
    );
  };

  const onStartNewDraft = async () => {
    if (!user?.id) return;
    await createSellDraft({
      ownerId: user.id,
      country: String(user.country || "Haiti"),
      currency: user.country === "Haiti" ? "HTG" : user.country === "Dominican Republic" ? "DOP" : "USD",
      city: user.city || "",
      location: user.location || "",
      makeActive: true,
    });
    router.push("/(tabs)/sell" as any);
  };

  const listHeader = (
    <View>
      {kpis ? (
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>Seller hub</Text>
          <Text style={styles.heroTitle}>My listings</Text>
          <Text style={styles.heroSub}>Manage inventory, visibility, boosts, and per-listing stats.</Text>
          <View style={styles.kpiRow}>
            {(
              [
                ["Active", kpis.active],
                ["Sold", kpis.sold],
                ["Draft / review", kpis.draft + localDrafts.length],
              ] as const
            ).map(([label, count]) => (
              <View key={label} style={styles.kpiChip}>
                <Text style={styles.kpiValue}>{count}</Text>
                <Text style={styles.kpiLabel}>{label}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.localDraftsBox} testID="my-listings-local-drafts">
        <View style={styles.localDraftsHead}>
          <Text style={styles.localDraftsTitle}>{t("sell_draftsTitle") || "Drafts"}</Text>
          <Pressable testID="my-listings-new-draft" onPress={() => void onStartNewDraft()}>
            <Text style={styles.localDraftsNew}>{t("sell_draftNew") || "Start a new product"}</Text>
          </Pressable>
        </View>
        {localDrafts.length === 0 ? (
          <Text style={styles.localDraftsEmpty}>{t("sell_draftEmpty") || "No local drafts"}</Text>
        ) : (
          localDrafts.map((draft) => {
            const thumb =
              draft.payload.images.find((i) => i.isCover)?.localUri ||
              draft.payload.images[0]?.localUri ||
              draft.payload.images[0]?.remoteUrl ||
              null;
            const completion = computeDraftCompletion(draft.payload);
            const title = draft.payload.title.trim() || (t("sell_titlePlaceholder") || "Untitled");
            return (
              <View key={draft.id} style={styles.localDraftCard}>
                {thumb ? (
                  <Image source={{ uri: thumb }} style={styles.localDraftThumb} contentFit="cover" />
                ) : (
                  <View style={[styles.localDraftThumb, styles.thumbEmpty]}>
                    <Feather name="file-text" size={18} color={FOREST} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.localDraftTitle} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={styles.localDraftMeta}>
                    {t("sell_draftLastSaved") || "Last saved"}{" "}
                    {new Date(draft.updatedAt || draft.savedAt).toLocaleString()}
                  </Text>
                  <Text style={styles.localDraftMeta}>
                    {t("sell_draftCompletion") || "Completion"} {completion.percent}%
                  </Text>
                  <View style={styles.localDraftActions}>
                    <Pressable
                      testID={`my-listings-continue-draft-${draft.id}`}
                      style={styles.localDraftBtn}
                      onPress={() => void onContinueDraft(draft)}
                    >
                      <Text style={styles.localDraftBtnText}>
                        {t("sell_draftContinue") || "Continue editing"}
                      </Text>
                    </Pressable>
                    <Pressable
                      testID={`my-listings-delete-draft-${draft.id}`}
                      onPress={() => onDeleteDraft(draft)}
                    >
                      <Text style={styles.localDraftDelete}>
                        {t("sell_draftDelete") || "Delete draft"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            );
          })
        )}
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader
        title="My listings"
        showBrand={false}
        showBack
        showCart={false}
        rightExtra={
          <Pressable testID="auto-my-listings-017befd1" onPress={() => router.push("/sell")} style={styles.headerAdd}>
            <Feather name="plus" size={20} color="#fff" />
          </Pressable>
        }
      />
      {rows === null && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
          <Text style={styles.loadingHint}>Loading your listings…</Text>
        </View>
      ) : (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          data={rows ?? []}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          ListHeaderComponent={listHeader}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather name="package" size={28} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>
                {error ? "Could not load listings" : "No listings yet"}
              </Text>
              <Text style={styles.emptySub}>
                {error || "Publish your first item to start selling on Flexa Market."}
              </Text>
              <Pressable
                testID="auto-my-listings-sell-cta"
                style={styles.ctaPrimary}
                onPress={() => router.push("/sell")}
              >
                <Feather name="plus-circle" size={18} color="#fff" />
                <Text style={styles.ctaPrimaryText}>Start selling</Text>
              </Pressable>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  headerAdd: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingHint: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  list: { paddingHorizontal: 12, paddingTop: 4 },
  hero: {
    marginBottom: 12,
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
  kpiRow: { flexDirection: "row", gap: 8, marginTop: 14 },
  kpiChip: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.2)",
  },
  kpiValue: { fontSize: 18, fontWeight: "900", color: "#FFFFFF" },
  kpiLabel: { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.85)", marginTop: 2 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    marginBottom: 12,
  },
  cardAccent: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    backgroundColor: FOREST,
    zIndex: 1,
  },
  cardMain: { flexDirection: "row", padding: 12, gap: 12, alignItems: "center" },
  thumb: { width: 76, height: 76, borderRadius: 14, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  meta: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  price: { marginTop: 4, fontSize: 16, fontWeight: "900", color: FOREST_DEEP },
  metaRow: { marginTop: 8, gap: 6 },
  statusBadge: {
    alignSelf: "flex-start",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusBadgeText: { fontSize: 11, fontWeight: "800" },
  statsText: { fontSize: 11, color: "#64748B", fontWeight: "600" },
  actions: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  actionsSecondRow: { borderTopWidth: 0 },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
  },
  actionText: { fontSize: 12, fontWeight: "800", color: FOREST },
  emptyCard: {
    alignItems: "center",
    padding: 28,
    gap: 10,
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
    paddingHorizontal: 8,
  },
  ctaPrimary: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: FOREST,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  ctaPrimaryText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  localDraftsBox: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  localDraftsHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  localDraftsTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  localDraftsNew: { color: FOREST, fontWeight: "800", fontSize: 12 },
  localDraftsEmpty: { color: "#64748B", fontSize: 13 },
  localDraftCard: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  localDraftThumb: {
    width: 56,
    height: 56,
    borderRadius: 10,
    backgroundColor: "#F1F5F9",
  },
  localDraftTitle: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  localDraftMeta: { fontSize: 11, color: "#64748B", marginTop: 2 },
  localDraftActions: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 },
  localDraftBtn: {
    backgroundColor: MINT,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  localDraftBtnText: { color: FOREST_DEEP, fontWeight: "800", fontSize: 12 },
  localDraftDelete: { color: "#B91C1C", fontWeight: "700", fontSize: 12 },
});