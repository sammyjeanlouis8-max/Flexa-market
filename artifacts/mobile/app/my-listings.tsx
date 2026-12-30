/**
 * Native My Listings — GET /api/users/:id/listings + edit/delete.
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
import { useScreenText } from "@/hooks/useScreenText";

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
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token, user, isLoading: authLoading } = useAuth();
  const [rows, setRows] = useState<SellerListing[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token || !user) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const data = await fetchSellerListings(user.id, { token });
        setRows(data);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load listings"));
        setRows((prev) => prev ?? []);
      } finally {
        setRefreshing(false);
      }
    },
    [token, user],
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
    Alert.alert(tr("Delete listing?"), item.title, [
      { text: tr("Cancel"), style: "cancel" },
      {
        text: tr("Delete"),
        style: "destructive",
        onPress: async () => {
          if (!token) return;
          try {
            await deleteListing(item.id, { token });
            setRows((prev) => (prev ?? []).filter((x) => x.id !== item.id));
          } catch (e) {
            Alert.alert(tr("Delete failed"), e instanceof Error ? e.message : tr("Try again"));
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
      Alert.alert(tr("Visibility"), e instanceof Error ? e.message : tr("Could not update listing visibility"));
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
                <Text style={[styles.statusBadgeText, { color: chip.color }]}>{tr(chip.label)}</Text>
              </View>
              <Text style={styles.statsText}>
                {item.viewCount ?? 0} {tr("views ·")} {item.favoriteCount ?? 0} saves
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
            <Text style={styles.actionText}>{tr("View")}</Text>
          </Pressable>
          <Pressable
            testID="auto-my-listings-f8da2c65"
            style={styles.actionBtn}
            onPress={() => router.push(`/sell-edit/${item.id}`)}
          >
            <Feather name="edit-2" size={16} color={FOREST} />
            <Text style={styles.actionText}>{tr("Edit")}</Text>
          </Pressable>
          <Pressable
            testID="auto-my-listings-f4fa0c9f"
            style={styles.actionBtn}
            onPress={() => router.push({ pathname: "/boost", params: { listingId: String(item.id) } })}
          >
            <Feather name="zap" size={16} color={ORANGE} />
            <Text style={[styles.actionText, { color: ORANGE }]}>{tr("Boost")}</Text>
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
            <Text style={styles.actionText}>{item.status === "removed" ? tr("Unhide") : tr("Hide")}</Text>
          </Pressable>
        </View>
        <View style={[styles.actions, styles.actionsSecondRow]}>
          <Pressable
            testID="auto-my-listings-fc2cd785"
            style={styles.actionBtn}
            onPress={() => router.push({ pathname: "/analytics", params: { listingId: String(item.id) } })}
          >
            <Feather name="bar-chart-2" size={16} color={FOREST} />
            <Text style={styles.actionText}>{tr("Statistics")}</Text>
          </Pressable>
          <Pressable
            testID="auto-my-listings-eb100790"
            style={styles.actionBtn}
            onPress={() => onDelete(item)}
          >
            <Feather name="trash-2" size={16} color="#B91C1C" />
            <Text style={[styles.actionText, { color: "#B91C1C" }]}>{tr("Delete")}</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  const listHeader = kpis ? (
    <View style={styles.hero}>
      <Text style={styles.heroEyebrow}>{tr("Seller hub")}</Text>
      <Text style={styles.heroTitle}>{tr("My listings")}</Text>
      <Text style={styles.heroSub}>{tr("Manage inventory, visibility, boosts, and per-listing stats.")}</Text>
      <View style={styles.kpiRow}>
        {(
          [
            ["Active", kpis.active],
            ["Sold", kpis.sold],
            ["Draft / review", kpis.draft],
          ] as const
        ).map(([label, count]) => (
          <View key={label} style={styles.kpiChip}>
            <Text style={styles.kpiValue}>{count}</Text>
            <Text style={styles.kpiLabel}>{tr(label)}</Text>
          </View>
        ))}
      </View>
    </View>
  ) : null;

  return (
    <View style={styles.root}>
      <AppHeader
        title={tr("My listings")}
        showBrand={false}
        showBack
        showCart={false}
        rightExtra={
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Add")} hitSlop={4} testID="auto-my-listings-017befd1" onPress={() => router.push("/sell")} style={styles.headerAdd}>
            <Feather name="plus" size={20} color="#fff" />
          </Pressable>
        }
      />
      {rows === null && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
          <Text style={styles.loadingHint}>{tr("Loading your listings…")}</Text>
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
                {error ? tr("Could not load listings") : tr("No listings yet")}
              </Text>
              <Text style={styles.emptySub}>
                {error || tr("Publish your first item to start selling on Flexa Market.")}
              </Text>
              <Pressable
                testID="auto-my-listings-sell-cta"
                style={styles.ctaPrimary}
                onPress={() => router.push("/sell")}
              >
                <Feather name="plus-circle" size={18} color="#fff" />
                <Text style={styles.ctaPrimaryText}>{tr("Start selling")}</Text>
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
});