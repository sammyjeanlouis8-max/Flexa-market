/**
 * Native My Drafts — pending/rejected listings + draft/expired boost campaigns.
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
import { AppHeader } from "@/components/shell/AppHeader";
import { useAuth } from "@/context/AuthContext";
import { fetchBoostAnalytics } from "@/lib/boostApi";
import { formatMoney } from "@/lib/orderUi";
import {
  fetchSellerListings,
  isDraftListing,
  type SellerListing,
} from "@/lib/sellerListingsApi";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

type Tab = "listings" | "boosts";

type BoostDraft = {
  boostId: number;
  listingId: number;
  title: string;
  thumbnail: string | null;
  status: string;
  budget: number;
};

function listingStatusLabel(l: SellerListing): string {
  return l.moderationStatus || l.lifecycleStatus || l.status || "draft";
}

function boostStatusStyle(status: string): { bg: string; fg: string } {
  const s = status.toLowerCase();
  if (s === "pending") return { bg: "#DBEAFE", fg: "#1D4ED8" };
  if (s === "paused") return { bg: "#FEF3C7", fg: "#B45309" };
  if (s === "expired") return { bg: "#F1F5F9", fg: "#475569" };
  return { bg: MINT, fg: FOREST_DARK };
}

export default function MyDraftsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user, isLoading: authLoading } = useAuth();
  const [tab, setTab] = useState<Tab>("listings");
  const [listings, setListings] = useState<SellerListing[] | null>(null);
  const [boosts, setBoosts] = useState<BoostDraft[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!token || !user) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const [mine, analytics] = await Promise.all([
          fetchSellerListings(user.id, { token }),
          fetchBoostAnalytics({ token }, { status: "all" }).catch(() => ({ campaigns: [] })),
        ]);
        setListings(mine.filter(isDraftListing));
        setBoosts(
          (analytics.campaigns || [])
            .filter((c) => ["draft", "pending", "paused", "expired"].includes(c.status))
            .map((c) => ({
              boostId: c.boostId,
              listingId: c.listingId,
              title: c.title,
              thumbnail: c.thumbnail,
              status: c.status,
              budget: c.budget,
            })),
        );
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load drafts"));
        setListings((p) => p ?? []);
        setBoosts((p) => p ?? []);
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

  const data = useMemo(
    () => (tab === "listings" ? listings ?? [] : boosts ?? []),
    [tab, listings, boosts],
  );

  const listingCount = listings?.length ?? 0;
  const boostCount = boosts?.length ?? 0;
  const pendingReview = useMemo(
    () =>
      (listings ?? []).filter(
        (l) => (l.moderationStatus || "").toLowerCase() === "pending",
      ).length,
    [listings],
  );

  const listHeader = (
    <View>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <Text style={styles.heroEyebrow}>{tr("Seller workspace")}</Text>
        <Text style={styles.heroTitle}>{tr("My drafts")}</Text>
        <Text style={styles.heroSub}>
          {tr("Unpublished listings and boost campaigns waiting to go live.")}
        </Text>
      </LinearGradient>

      <View style={styles.statsGrid}>
        <View style={styles.statTile}>
          <Feather name="file-text" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{listingCount}</Text>
          <Text style={styles.statLabel}>{tr("Listing drafts")}</Text>
        </View>
        <View style={styles.statTile}>
          <Feather name="zap" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{boostCount}</Text>
          <Text style={styles.statLabel}>{tr("Boost drafts")}</Text>
        </View>
        <View style={styles.statTile}>
          <Feather name="clock" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{pendingReview}</Text>
          <Text style={styles.statLabel}>{tr("In review")}</Text>
        </View>
        <View style={styles.statTile}>
          <Feather name="layers" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{listingCount + boostCount}</Text>
          <Text style={styles.statLabel}>{tr("Total saved")}</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {(["listings", "boosts"] as Tab[]).map((t) => {
          const on = tab === t;
          const count = t === "listings" ? listingCount : boostCount;
          return (
            <Pressable
              testID="auto-my-drafts-a0e36f82"
              key={t}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => setTab(t)}
            >
              <Feather
                name={t === "listings" ? "package" : "zap"}
                size={14}
                color={on ? "#fff" : FOREST}
              />
              <Text style={[styles.tabText, on && styles.tabTextOn]}>
                {t === "listings" ? tr("Listings") : tr("Boosts")}
                {listings !== null && boosts !== null ? ` (${count})` : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title={tr("My drafts")} showBrand={false} showBack showCart={false} />
      {listings === null && boosts === null && !error ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
          <Text style={styles.loadingHint}>{tr("Loading drafts…")}</Text>
        </View>
      ) : (
        <FlatList
          data={data as any[]}
          keyExtractor={(item) =>
            tab === "listings" ? `l-${item.id}` : `b-${item.boostId}`
          }
          ListHeaderComponent={listHeader}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor={FOREST}
            />
          }
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 32 }]}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconWrap}>
                <Feather
                  name={tab === "listings" ? "file-text" : "zap"}
                  size={26}
                  color={FOREST}
                />
              </View>
              <Text style={styles.emptyTitle}>
                {error ? tr("Could not load drafts") : tab === "listings" ? tr("No listing drafts") : tr("No boost drafts")}
              </Text>
              <Text style={styles.emptySub}>
                {error || (tab === "listings" ? tr("Save a listing from Sell to see it here.") : tr("Paused or draft boosts appear in this tab."))}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            if (tab === "listings") {
              const l = item as SellerListing;
              const status = listingStatusLabel(l);
              return (
                <Pressable
                  testID="auto-my-drafts-1a180748"
                  style={styles.card}
                  onPress={() => router.push(`/sell-edit/${l.id}`)}
                >
                  {l.images?.[0] ? (
                    <Image source={{ uri: l.images[0] }} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Feather name="image" size={20} color={FOREST} />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.title} numberOfLines={2}>
                      {l.title}
                    </Text>
                    <View style={styles.statusPill}>
                      <Text style={styles.statusPillText}>{status}</Text>
                    </View>
                    <Text style={styles.price}>
                      {formatMoney(Number(l.price), l.currency)}
                    </Text>
                  </View>
                  <View style={styles.chevronTile}>
                    <Feather name="edit-2" size={16} color={FOREST} />
                  </View>
                </Pressable>
              );
            }
            const b = item as BoostDraft;
            const chip = boostStatusStyle(b.status);
            return (
              <Pressable
                testID="auto-my-drafts-3da5b185"
                style={styles.card}
                onPress={() =>
                  router.push({ pathname: "/boost", params: { listingId: String(b.listingId) } })
                }
              >
                {b.thumbnail ? (
                  <Image source={{ uri: b.thumbnail }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]}>
                    <Feather name="zap" size={20} color={FOREST} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.title} numberOfLines={2}>
                    {b.title}
                  </Text>
                  <View style={[styles.statusPill, { backgroundColor: chip.bg }]}>
                    <Text style={[styles.statusPillText, { color: chip.fg }]}>{b.status}</Text>
                  </View>
                  <Text style={styles.price}>{formatMoney(b.budget)}</Text>
                </View>
                <View style={styles.chevronTile}>
                  <Feather name="chevron-right" size={18} color={FOREST} />
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  hero: {
    marginBottom: 12,
    borderRadius: 20,
    padding: 16,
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
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  statIcon: { marginBottom: 4 },
  statValue: { fontSize: 20, fontWeight: "900", color: FOREST_DARK },
  statLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "#64748B",
    marginTop: 2,
    textAlign: "center",
  },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 8 },
  tab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  tabOn: { backgroundColor: FOREST_DARK, borderColor: FOREST_DARK },
  tabText: { fontWeight: "800", fontSize: 13, color: FOREST_DARK },
  tabTextOn: { color: "#fff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingHint: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  list: { paddingHorizontal: 12, paddingTop: 4 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  thumb: { width: 68, height: 68, borderRadius: 12, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "800", color: "#0F172A" },
  statusPill: {
    alignSelf: "flex-start",
    marginTop: 6,
    backgroundColor: "#F1F5F9",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#475569",
    textTransform: "capitalize",
  },
  price: { marginTop: 6, fontSize: 14, fontWeight: "900", color: FOREST },
  chevronTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCard: {
    marginTop: 24,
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
});