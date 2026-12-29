/**
 * Native public seller shop — GET /api/users/:id + /listings
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { listingDetailCountryParam } from "@/lib/listingDetailCountry";
import type { Listing } from "@/lib/api";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { formatMoney } from "@/lib/orderUi";
import { blockUser, reportContent } from "@/lib/engagementApi";
import {
  fetchShopListings,
  fetchShopProfile,
  followShop,
  unfollowShop,
  type PublicShop,
} from "@/lib/shopApi";
import { CATALOG_LIST_VIRTUALIZATION } from "@/lib/listVirtualization";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";

export default function ShopScreen() {
  const tr = useScreenText();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user } = useAuth();
  const { country, isReady: marketReady } = useMarketplace();
  const shopCountry = listingDetailCountryParam(country, user?.country);
  const [shop, setShop] = useState<PublicShop | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [followBusy, setFollowBusy] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" = "initial") => {
      if (!id || !marketReady) return;
      if (mode === "refresh") setRefreshing(true);
      else setLoading(true);
      try {
        const [profile, rows] = await Promise.all([
          fetchShopProfile(id, { token }),
          fetchShopListings(id, { token, country: shopCountry }),
        ]);
        setShop(profile);
        setListings(rows);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load shop"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id, token, marketReady, shopCountry],
  );

  useEffect(() => {
    void load("initial");
  }, [load]);

  const onFollow = async () => {
    if (!token) {
      router.push("/auth/login");
      return;
    }
    if (!shop) return;
    if (user?.id === shop.id) return;
    setFollowBusy(true);
    try {
      if (shop.isFollowing) await unfollowShop(shop.id, { token });
      else await followShop(shop.id, { token });
      await load("refresh");
    } catch (e) {
      Alert.alert(tr("Follow failed"), e instanceof Error ? e.message : tr("Try again"));
    } finally {
      setFollowBusy(false);
    }
  };

  const onReportSeller = () => {
    if (!shop || user?.id === shop.id) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    Alert.alert(tr("Report seller"), tr("Report this seller to Flexa moderation?"), [
      { text: tr("Cancel"), style: "cancel" },
      {
        text: tr("Inappropriate"),
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: shop.id, reason: "Inappropriate shop" },
            token,
          )
            .then(() => Alert.alert(tr("Reported"), tr("Thanks — our team will review this seller.")))
            .catch((e: unknown) =>
              Alert.alert(tr("Report failed"), e instanceof Error ? e.message : tr("Try again")),
            ),
      },
      {
        text: tr("Scam / fraud"),
        style: "destructive",
        onPress: () =>
          void reportContent(
            { targetType: "user", targetId: shop.id, reason: "Suspected shop scam" },
            token,
          )
            .then(() => Alert.alert(tr("Reported"), tr("Thanks — our team will review this seller.")))
            .catch((e: unknown) =>
              Alert.alert(tr("Report failed"), e instanceof Error ? e.message : tr("Try again")),
            ),
      },
    ]);
  };

  const onBlockSeller = () => {
    if (!shop || user?.id === shop.id) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    Alert.alert(tr("Block seller"), tr("You will no longer see this seller’s listings or messages. Continue?"), [
      { text: tr("Cancel"), style: "cancel" },
      {
        text: tr("Block"),
        style: "destructive",
        onPress: () =>
          void blockUser(shop.id, token)
            .then(() => Alert.alert(tr("Blocked"), tr("Seller blocked.")))
            .catch((e: unknown) =>
              Alert.alert(tr("Block failed"), e instanceof Error ? e.message : tr("Try again")),
            ),
      },
    ]);
  };

  const avatarUri = useMemo(
    () => resolveMediaUrl(shop?.avatar) || shop?.avatar || null,
    [shop?.avatar],
  );

  const listingCount = shop?.listingCount ?? listings.length;
  const ratingLabel =
    shop && Number(shop.rating ?? 0) > 0 ? Number(shop.rating).toFixed(1) : "—";

  const header = (
    <View>
      <LinearGradient
        colors={[FOREST, FOREST_DARK]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.avatarRing}>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Feather name="user" size={32} color="rgba(255,255,255,0.7)" />
            </View>
          )}
          {shop?.isVerified ? (
            <View style={styles.verifyBadge}>
              <Feather name="check" size={11} color="#fff" />
            </View>
          ) : null}
        </View>
        <Text style={styles.heroName} numberOfLines={1}>
          {shop?.name || tr("Seller")}
        </Text>
        {shop?.bio ? (
          <Text style={styles.heroBio} numberOfLines={3}>
            {shop.bio}
          </Text>
        ) : null}
        <View style={styles.locationRow}>
          <Feather name="map-pin" size={12} color="rgba(255,255,255,0.75)" />
          <Text style={styles.heroMeta} numberOfLines={1}>
            {shop?.location || shop?.country || "—"}
          </Text>
        </View>
        {user?.id !== shop?.id ? (
          <Pressable
            testID="auto-id-b1679c4a"
            style={[styles.follow, shop?.isFollowing && styles.following]}
            disabled={followBusy}
            onPress={() => void onFollow()}
          >
            <Feather
              name={shop?.isFollowing ? "user-check" : "user-plus"}
              size={14}
              color="#fff"
            />
            <Text style={styles.followText}>{shop?.isFollowing ? tr("Following") : tr("Follow")}</Text>
          </Pressable>
        ) : null}
        {user?.id !== shop?.id && shop ? (
          <View style={styles.safetyRow}>
            <Pressable testID="shop-report-seller" style={styles.safetyBtn} onPress={onReportSeller}>
              <Text style={styles.safetyText}>{tr("Report")}</Text>
            </Pressable>
            <Pressable testID="shop-block-seller" style={styles.safetyBtn} onPress={onBlockSeller}>
              <Text style={styles.safetyText}>{tr("Block")}</Text>
            </Pressable>
          </View>
        ) : null}
        {error ? <Text style={styles.heroError}>{error}</Text> : null}
      </LinearGradient>

      <View style={styles.statsGrid}>
        <View style={styles.statTile}>
          <Feather name="star" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{ratingLabel}</Text>
          <Text style={styles.statLabel}>{shop?.reviewCount ?? 0} reviews</Text>
        </View>
        <View style={styles.statTile}>
          <Feather name="package" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{listingCount}</Text>
          <Text style={styles.statLabel}>{tr("Listings")}</Text>
        </View>
        <View style={styles.statTile}>
          <Feather name="shopping-bag" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{shop?.totalSales ?? 0}</Text>
          <Text style={styles.statLabel}>{tr("Sales")}</Text>
        </View>
        <View style={styles.statTile}>
          <Feather name="users" size={14} color={FOREST} style={styles.statIcon} />
          <Text style={styles.statValue}>{shop?.followerCount ?? 0}</Text>
          <Text style={styles.statLabel}>{tr("Followers")}</Text>
        </View>
      </View>

      <View style={styles.sectionHead}>
        <View style={styles.sectionIcon}>
          <Feather name="grid" size={16} color={FOREST} />
        </View>
        <Text style={styles.section}>{tr("Listings")}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <AppHeader title={tr("Shop")} showBrand={false} showBack />
      {loading && !shop ? (
        <View style={styles.center}>
          <ActivityIndicator color={FOREST} />
          <Text style={styles.loadingHint}>{tr("Loading storefront…")}</Text>
        </View>
      ) : (
        <FlatList
          {...CATALOG_LIST_VIRTUALIZATION}
          data={listings}
          keyExtractor={(item) => String(item.id)}
          ListHeaderComponent={header}
          numColumns={2}
          columnWrapperStyle={styles.row}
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
                <Feather name="package" size={26} color={FOREST} />
              </View>
              <Text style={styles.emptyTitle}>{tr("No public listings")}</Text>
              <Text style={styles.emptySub}>{tr("This seller has not published items yet.")}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              testID="auto-id-3b7f3881"
              style={styles.card}
              onPress={() => router.push(`/listing/${item.id}`)}
            >
              {item.images?.[0] ? (
                <Image source={{ uri: item.images[0] }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]}>
                  <Feather name="image" size={20} color={FOREST} />
                </View>
              )}
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.cardPrice}>
                  {formatMoney(Number(item.price), item.currency)}
                </Text>
              </View>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingHint: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  list: { paddingHorizontal: 12, paddingTop: 4 },
  hero: {
    borderRadius: 20,
    padding: 20,
    alignItems: "center",
    marginBottom: 12,
  },
  avatarRing: { position: "relative" },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.35)",
  },
  avatarEmpty: { alignItems: "center", justifyContent: "center" },
  verifyBadge: {
    position: "absolute",
    right: 2,
    bottom: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#059669",
    borderWidth: 2,
    borderColor: FOREST_DARK,
    alignItems: "center",
    justifyContent: "center",
  },
  heroName: {
    marginTop: 12,
    fontSize: 22,
    fontWeight: "900",
    color: "#FFFFFF",
    maxWidth: "100%",
  },
  heroBio: {
    marginTop: 8,
    textAlign: "center",
    color: "rgba(255,255,255,0.88)",
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 8,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
    maxWidth: "100%",
  },
  heroMeta: { fontSize: 12, color: "rgba(255,255,255,0.78)", flex: 1 },
  follow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.45)",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 14,
  },
  following: { backgroundColor: "rgba(255,255,255,0.12)" },
  safetyRow: { flexDirection: "row", gap: 8, marginTop: 12, width: "100%" },
  safetyBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.28)",
  },
  safetyText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  followText: { color: "#fff", fontWeight: "800", fontSize: 13 },
  heroError: { marginTop: 10, color: "#FECACA", fontSize: 12, textAlign: "center" },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 14,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 10,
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
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  sectionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  row: { gap: 10 },
  card: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    marginBottom: 10,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  thumb: { width: "100%", aspectRatio: 1, backgroundColor: MINT },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  cardBody: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 10 },
  cardTitle: { fontSize: 13, fontWeight: "800", color: "#0F172A", minHeight: 34 },
  cardPrice: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: "900",
    color: FOREST,
  },
  emptyCard: {
    marginTop: 8,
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
  emptyTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  emptySub: { marginTop: 8, fontSize: 13, color: "#64748B", textAlign: "center" },
});