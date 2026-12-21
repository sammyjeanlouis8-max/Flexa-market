import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Modal,
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleProductList } from "@/components/wholesale/WholesaleProductList";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import {
  fetchStore,
  requestWholesaleQuote,
  startWholesaleChat,
  type WholesaleProduct,
  type WholesaleSellerProfile,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { WHOLESALE_COLORS, wholesaleTheme as T } from "@/lib/wholesaleTheme";

type ProfileTab = "products" | "about" | "reviews" | "warehouses";

export default function WholesaleStoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sellerId = Number(id);
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const { country } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const browseCountry = browse.allCountries ? undefined : browse.country;
  const router = useRouter();
  const isOwner = Boolean(user?.id) && Number(user!.id) === Number(sellerId);
  const [sellerName, setSellerName] = useState("");
  const [sellerAvatar, setSellerAvatar] = useState<string | null>(null);
  const [sellerCountry, setSellerCountry] = useState<string | null>(null);
  const [ratings, setRatings] = useState<{ stars: number; count: number }[]>([]);
  const [profile, setProfile] = useState<WholesaleSellerProfile | null>(null);
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [tab, setTab] = useState<ProfileTab>("products");
  const limit = 20;
  const loadedCount = useRef(0);
  const lastLoader = useRef<unknown>(null);

  const settings = (profile?.settings || {}) as {
    logoUrl?: string | null;
    coverUrl?: string | null;
    showStock?: boolean;
  };
  const coverUrl =
    settings.coverUrl
    || warehouses.find((w) => w.coverImageUrl)?.coverImageUrl
    || null;
  const logoUrl = settings.logoUrl || sellerAvatar || null;
  const businessName = profile?.businessName || sellerName || "Wholesale store";
  const primaryWarehouse = warehouses[0] || null;
  const city = primaryWarehouse?.city || null;
  const verified = warehouses.some((w) => w.verificationStatus === "verified");
  const showAddProduct = isOwner && tab === "products" && products.length > 0;

  const currentRequest = useRef<AbortController | null>(null);
  const load = useCallback(async (nextOffset = 0, append = false) => {
    if (!Number.isFinite(sellerId)) {
      setLoading(false);
      return;
    }
    currentRequest.current?.abort();
    const controller = new AbortController();
    currentRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError(null);
    try {
      const page = (offset: number) => fetchStore(sellerId, {
        token,
        signal: controller.signal,
        // Owner store: no shopping-country filter so multi-country listings stay visible.
        // Visitors/staff: same country as Accueil (marketplace switcher for Moderator+).
        country: isOwner ? undefined : browseCountry,
        limit,
        offset,
      });
      // Keep the scroll container mounted and refresh all previously loaded
      // pages before replacing the visible rows when returning from a PDP.
      const data = await page(nextOffset);
      const rows = [...data.products];
      let more = data.pagination.hasMore;
      while (!append && rows.length && rows.length < loadedCount.current && more && !controller.signal.aborted) {
        const next = await page(rows.length);
        if (!next.products.length) { more = false; break; }
        rows.push(...next.products);
        more = next.pagination.hasMore;
      }
      if (currentRequest.current !== controller) return;
      setSellerName(data.seller.name);
      setSellerAvatar(data.seller.avatar);
      setSellerCountry(data.seller.country);
      if (!append) setRatings(data.ratings ?? []);
      setProfile(data.profile);
      setWarehouses(data.warehouses);
      setProducts(prev => Array.from(new Map((append ? [...prev, ...rows] : rows).map(item => [item.id, item])).values()));
      setHasMore(more);
      loadedCount.current = nextOffset + rows.length;
      setOffset(loadedCount.current);
    } catch {
      if (currentRequest.current !== controller) return;
      setError("wholesale_loadError");
      if (!append) setProducts([]);
    } finally {
      clearTimeout(timeout);
      if (currentRequest.current === controller) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [token, sellerId, browseCountry, isOwner]);

  useFocusEffect(useCallback(() => {
    if (lastLoader.current !== load) {
      lastLoader.current = load;
      loadedCount.current = 0;
      setProducts([]);
      setProfile(null);
      setWarehouses([]);
      setTab("products");
    }
    void load(0, false);
    return () => {
      currentRequest.current?.abort();
      currentRequest.current = null;
    };
  }, [load]));

  const requireAuth = () => {
    if (!token) {
      router.push("/login" as any);
      return false;
    }
    return true;
  };

  const [picker, setPicker] = useState<"chat" | "quote" | null>(null);
  const choose = (action: "chat" | "quote") => {
    if (!requireAuth()) return;
    if (!products.length) return Alert.alert("", t("wholesale_emptyTitle"));
    setPicker(action);
  };
  const onContact = async (product: WholesaleProduct) => {
    if (!requireAuth() || busy) return;
    setBusy(true);
    try {
      const conv = await startWholesaleChat(
        {
          sellerId,
          productId: product.id,
          productTitle: product.title,
          qty: Math.max(1, product.minOrderQty || 1),
        },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not start chat");
    } finally {
      setBusy(false);
    }
  };

  const onQuote = async (product: WholesaleProduct) => {
    if (!requireAuth() || busy) return;
    setBusy(true);
    try {
      const result = await requestWholesaleQuote(
        {
          sellerId,
          productId: product.id,
          qty: Math.max(2, product.minOrderQty || 2),
        },
        { token },
      );
      router.push(`/chat/${result.conversationId}` as any);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not request quote");
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    try {
      await Share.share({
        message: `${businessName} — Flexa Wholesale\nhttps://flexamarket.com/wholesale/stores/${sellerId}`,
      });
    } catch {
      /* ignore */
    }
  };

  const tabs = useMemo(
    () =>
      [
        { key: "products" as const, label: t("wholesale.home.products") || "Products" },
        { key: "about" as const, label: t("wholesale_about") || "About" },
        { key: "reviews" as const, label: t("wholesale_reviewsTitle") || "Reviews" },
        { key: "warehouses" as const, label: t("wholesale.home.warehouses") || "Warehouses" },
      ],
    [t],
  );

  return (
    <WholesaleGate>
      <WholesaleShell
        showBack
        title={undefined}
        subtitle={undefined}
        showHeaderSell={false}
        scroll={false}
      >
        {loading && products.length === 0 && !profile ? (
          <ActivityIndicator color={WHOLESALE_COLORS.primary} style={{ marginTop: 24 }} />
        ) : error && products.length === 0 ? (
          <Pressable accessibilityRole="button" onPress={() => void load()}>
            <Text style={styles.error}>{t("wholesale_loadError")} · {t("wholesale_retry")}</Text>
          </Pressable>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.coverWrap} testID="wholesale-store-cover">
              {coverUrl ? (
                <Image source={{ uri: coverUrl }} style={styles.cover} contentFit="cover" />
              ) : (
                <View style={[styles.cover, styles.coverEmpty]} />
              )}
            </View>

            <View style={styles.identityBlock}>
              <View style={styles.avatarWrap} testID="wholesale-store-avatar">
                {logoUrl ? (
                  <Image source={{ uri: logoUrl }} style={styles.avatar} contentFit="cover" />
                ) : (
                  <View style={[styles.avatar, styles.avatarEmpty]}>
                    <Feather name="briefcase" size={32} color={WHOLESALE_COLORS.primary} />
                  </View>
                )}
              </View>

              <Text style={styles.businessName} numberOfLines={2}>{businessName}</Text>
              <Text style={styles.username} numberOfLines={1}>
                @{String(sellerName || "supplier").toLowerCase().replace(/\s+/g, "")}
              </Text>
              <Text style={styles.location} numberOfLines={1}>
                {[city, sellerCountry || primaryWarehouse?.country].filter(Boolean).join(", ") || "—"}
              </Text>
              {verified ? (
                <View style={styles.verifiedPill}>
                  <Feather name="check" size={12} color="#fff" />
                  <Text style={styles.verifiedText}>{t("wholesale_verified") || "Verified"}</Text>
                </View>
              ) : null}
              {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

              {isOwner ? (
                <View style={styles.actionsRow}>
                  <Pressable
                    style={styles.outlineBtn}
                    onPress={() => router.push("/wholesale/seller/settings" as any)}
                    testID="wholesale-store-edit-profile"
                  >
                    <Feather name="edit-2" size={14} color={WHOLESALE_COLORS.primary} />
                    <Text style={styles.outlineBtnText}>
                      {t("wholesale_editProfile") || "Modifier le profil"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.outlineBtn}
                    onPress={() => router.push("/wholesale/seller/warehouse" as any)}
                    testID="wholesale-store-manage-warehouses"
                  >
                    <Feather name="home" size={14} color={WHOLESALE_COLORS.primary} />
                    <Text style={styles.outlineBtnText}>
                      {t("wholesale_myWarehouses") || "Manage warehouses"}
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.actionsRow}>
                  <Pressable
                    style={[styles.primaryBtn, busy && styles.disabled]}
                    disabled={busy}
                    onPress={() => choose("chat")}
                    testID="wholesale-store-contact"
                  >
                    <Feather name="message-circle" size={14} color="#fff" />
                    <Text style={styles.primaryBtnText}>
                      {t("wholesale_contactSupplier") || t("wholesale_contact") || "Contact"}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.primaryBtn, busy && styles.disabled]}
                    disabled={busy}
                    onPress={() => choose("quote")}
                    testID="wholesale-store-quote"
                  >
                    <Feather name="file-text" size={14} color="#fff" />
                    <Text style={styles.primaryBtnText}>
                      {t("wholesale_requestQuote") || "Request a quote"}
                    </Text>
                  </Pressable>
                  <Pressable hitSlop={6} style={styles.iconAction} onPress={() => requireAuth() && router.push("/wholesale/favorites")} testID="wholesale-store-favorite">
                    <Feather name="heart" size={16} color={WHOLESALE_COLORS.primary} />
                  </Pressable>
                  <Pressable hitSlop={6} style={styles.iconAction} onPress={() => void onShare()} testID="wholesale-store-share">
                    <Feather name="share-2" size={16} color={WHOLESALE_COLORS.primary} />
                  </Pressable>
                </View>
              )}

              {!isOwner ? (
                <View style={styles.safetyRow}>
                  <Pressable
                    testID="wholesale-store-report"
                    style={styles.safetyBtn}
                    onPress={() => {
                      if (!requireAuth()) return;
                      Alert.alert("Report supplier", "Report this wholesale store to Flexa moderation?", [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Report",
                          style: "destructive",
                          onPress: () =>
                            void reportContent(
                              {
                                targetType: "user",
                                targetId: sellerId,
                                reason: "Inappropriate wholesale store",
                              },
                              token!,
                            )
                              .then(() => Alert.alert("Reported", "Thanks — our team will review this supplier."))
                              .catch((e: unknown) =>
                                Alert.alert("Report failed", e instanceof Error ? e.message : "Try again"),
                              ),
                        },
                      ]);
                    }}
                  >
                    <Text style={styles.safetyText}>Report</Text>
                  </Pressable>
                  <Pressable
                    testID="wholesale-store-block"
                    style={styles.safetyBtn}
                    onPress={() => {
                      if (!requireAuth()) return;
                      Alert.alert("Block supplier", "You will no longer see this supplier’s products or messages. Continue?", [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Block",
                          style: "destructive",
                          onPress: () =>
                            void blockUser(sellerId, token!)
                              .then(() => Alert.alert("Blocked", "Supplier blocked."))
                              .catch((e: unknown) =>
                                Alert.alert("Block failed", e instanceof Error ? e.message : "Try again"),
                              ),
                        },
                      ]);
                    }}
                  >
                    <Text style={styles.safetyText}>Block</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabRow}
              testID="wholesale-store-tabs"
            >
              {tabs.map((item) => {
                const on = tab === item.key;
                return (
                  <Pressable
                    key={item.key}
                    style={[styles.tabChip, on && styles.tabChipOn]}
                    onPress={() => setTab(item.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    testID={
                      item.key === "products"
                        ? "wholesale-store-tab-products"
                        : item.key === "about"
                          ? "wholesale-store-tab-about"
                          : item.key === "reviews"
                            ? "wholesale-store-tab-reviews"
                            : "wholesale-store-tab-warehouses"
                    }
                  >
                    <Text style={[styles.tabChipText, on && styles.tabChipTextOn]} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {tab === "products" ? (
              <View>
                <View style={styles.productsHeader}>
                  <Text style={styles.productsHeading}>
                    {isOwner
                      ? (t("wholesale_myProducts") || "My products")
                      : (t("wholesale.home.products") || "Products")}
                  </Text>
                  {showAddProduct ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("wholesale_addProduct")}
                      hitSlop={6}
                      onPress={() => router.push("/wholesale/seller/new")}
                      style={styles.addProductButton}
                      testID="wholesale-store-add-product"
                    >
                      <Feather name="plus" size={16} color="#FFFFFF" />
                      <Text style={styles.addProductLabel}>
                        {t("wholesale.home.add") || t("wholesale_addProduct") || "Add"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {error && products.length > 0 ? (
                  <Pressable accessibilityRole="button" onPress={() => void load(offset, true)}>
                    <Text style={styles.error}>{t("wholesale_loadError")} · {t("wholesale_retry")}</Text>
                  </Pressable>
                ) : null}
                <WholesaleProductList
                  products={products}
                  layout="store"
                  isStoreOwner={isOwner}
                  empty={
                    isOwner
                      ? (t("wholesale_ownerEmptyProducts") || "You have not published a product yet.")
                      : (t("wholesale_noSearchMatches") || "No products match your search.")
                  }
                  hasMore={hasMore}
                  loadingMore={loadingMore}
                  onLoadMore={() => void load(offset, true)}
                />
                {isOwner && products.length === 0 && !loading ? (
                  <Pressable
                    style={[styles.addProductButton, { alignSelf: "center", marginTop: 16 }]}
                    onPress={() => router.push("/wholesale/seller/new")}
                    accessibilityRole="button"
                    testID="wholesale-store-empty-add"
                  >
                    <Feather name="plus" size={16} color="#FFFFFF" />
                    <Text style={styles.addProductLabel}>
                      {t("wholesale_addProduct") || "+ Add a product"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {tab === "about" ? (
              <View style={styles.panel} testID="wholesale-store-about">
                <Text style={styles.panelTitle}>{t("wholesale_about") || "About"}</Text>
                <Text style={styles.panelBody}>
                  {profile?.bio
                    || t("wholesale_aboutEmpty")
                    || "This supplier has not added a description yet."}
                </Text>
                {profile?.phone ? <Text style={styles.meta}>☎ {profile.phone}</Text> : null}
                {profile?.website ? <Text style={styles.meta}>{profile.website}</Text> : null}
                {primaryWarehouse ? (
                  <Text style={styles.meta}>
                    {t("wholesale_depot") || "Depot"}: {primaryWarehouse.name} · {primaryWarehouse.city}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {tab === "reviews" ? (
              <View style={styles.panel} testID="wholesale-store-reviews">
                <Text style={styles.panelTitle}>{t("wholesale_reviewsTitle") || "Reviews"}</Text>
                {ratings.length ? ratings.map(({ stars, count }) => (
                  <Text style={styles.panelBody} key={stars}>{stars} / 5 ★ · {count}</Text>
                )) : <Text style={styles.panelBody}>{t("wholesale_noReviewsYet") || "No reviews yet."}</Text>}
              </View>
            ) : null}

            {tab === "warehouses" ? (
              <View style={styles.panel} testID="wholesale-store-warehouses">
                <Text style={styles.panelTitle}>
                  {t("wholesale.home.warehouses") || "Warehouses"}
                </Text>
                {warehouses.length === 0 ? (
                  <Text style={styles.panelBody}>
                    {t("wholesale_noWarehousesYet") || "No warehouses yet."}
                  </Text>
                ) : (
                  warehouses.map((w) => (
                    <Pressable
                      key={w.id}
                      onPress={() => router.push(`/wholesale/warehouses/${w.id}` as any)}
                      style={styles.warehouseRow}
                      testID={`wholesale-store-warehouse-${w.id}`}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.warehouseName}>{w.name}</Text>
                        <Text style={styles.meta}>
                          {w.city}, {w.country}
                          {w.verificationStatus === "verified" ? " · ✓" : ""}
                        </Text>
                      </View>
                      <Feather name="chevron-right" size={16} color={T.muted} />
                    </Pressable>
                  ))
                )}
                {isOwner ? (
                  <Pressable
                    style={[styles.addProductButton, { marginTop: 12 }]}
                    onPress={() =>
                      router.push({
                        pathname: "/wholesale/seller/warehouse",
                        params: { new: "1" },
                      } as any)
                    }
                  >
                    <Feather name="plus" size={16} color="#fff" />
                    <Text style={styles.addProductLabel}>
                      {t("wholesale_addWarehouse") || "Add warehouse"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        )}
        <Modal visible={!!picker} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
          <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#0006" }}>
            <View style={{ maxHeight: "80%", backgroundColor: "white", padding: 20, paddingBottom: 36, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
              <Text style={styles.panelTitle}>{t("wholesale_chooseItem")}</Text>
              <Text style={styles.panelBody}>{picker === "chat" ? t("wholesale_contactSupplier") : t("wholesale_requestQuote")}</Text>
              <ScrollView>
                {products.map(product => (
                  <Pressable accessibilityRole="button" key={product.id} style={{ paddingVertical: 16 }} onPress={() => {
                    const action = picker;
                    setPicker(null);
                    if (action === "chat") void onContact(product);
                    if (action === "quote") void onQuote(product);
                  }}>
                    <Text style={styles.panelBody}>{product.title} · {product.minOrderQty} {product.wholesaleUnitType}</Text>
                  </Pressable>
                ))}
                {hasMore && <Pressable disabled={loadingMore} onPress={() => void load(offset, true)}>
                  <Text style={styles.panelBody}>{t("wholesale_loadMore")}</Text>
                </Pressable>}
              </ScrollView>
              <Pressable style={styles.primaryBtn} onPress={() => setPicker(null)}>
                <Text style={styles.primaryBtnText}>{t("wholesale_closePicker")}</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 32 },
  coverWrap: { width: "100%", backgroundColor: WHOLESALE_COLORS.mint },
  cover: {
    width: "100%",
    aspectRatio: 2.4,
    backgroundColor: WHOLESALE_COLORS.mint,
  },
  coverEmpty: { backgroundColor: WHOLESALE_COLORS.primary },
  identityBlock: {
    paddingHorizontal: 16,
    marginTop: -48,
    marginBottom: 12,
  },
  avatarWrap: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 4,
    borderColor: WHOLESALE_COLORS.white,
    overflow: "hidden",
    backgroundColor: WHOLESALE_COLORS.white,
    marginBottom: 12,
  },
  avatar: { width: "100%", height: "100%" },
  avatarEmpty: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: WHOLESALE_COLORS.mint,
  },
  businessName: {
    fontSize: 22,
    fontWeight: "800",
    color: WHOLESALE_COLORS.text,
  },
  username: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: "600",
    color: WHOLESALE_COLORS.secondaryText,
  },
  location: {
    marginTop: 4,
    fontSize: 13,
    color: WHOLESALE_COLORS.secondaryText,
  },
  verifiedPill: {
    marginTop: 8,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: WHOLESALE_COLORS.success,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  verifiedText: { color: "#fff", fontSize: 11, fontWeight: "800" },
  bio: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: WHOLESALE_COLORS.text,
  },
  actionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
    alignItems: "center",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: WHOLESALE_COLORS.primary,
    borderRadius: 24,
    paddingHorizontal: 14,
    minHeight: 44,
  },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  outlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.primary,
    borderRadius: 24,
    paddingHorizontal: 14,
    minHeight: 44,
    backgroundColor: WHOLESALE_COLORS.white,
  },
  outlineBtnText: { color: WHOLESALE_COLORS.primary, fontWeight: "700", fontSize: 13 },
  iconAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: WHOLESALE_COLORS.white,
  },
  disabled: { opacity: 0.6 },
  safetyRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  safetyBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  safetyText: { fontSize: 13, fontWeight: "800", color: T.ink },
  tabRow: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  tabChip: {
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: WHOLESALE_COLORS.border,
    backgroundColor: WHOLESALE_COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  tabChipOn: {
    backgroundColor: WHOLESALE_COLORS.primary,
    borderColor: WHOLESALE_COLORS.primary,
  },
  tabChipText: { fontSize: 13, fontWeight: "600", color: "#344054" },
  tabChipTextOn: { color: "#fff", fontWeight: "700" },
  productsHeader: {
    flexWrap: "wrap",
    gap: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    paddingHorizontal: 16,
  },
  productsHeading: {
    fontSize: 20,
    color: WHOLESALE_COLORS.text,
    fontWeight: "800",
  },
  addProductButton: {
    backgroundColor: WHOLESALE_COLORS.primary,
    borderRadius: 24,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    minHeight: 44,
    alignSelf: "flex-start",
  },
  addProductLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  panel: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
  panelTitle: { fontSize: 18, fontWeight: "800", color: WHOLESALE_COLORS.text },
  panelBody: { fontSize: 14, lineHeight: 20, color: WHOLESALE_COLORS.secondaryText },
  meta: { fontSize: 13, color: T.ink },
  warehouseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: WHOLESALE_COLORS.border,
  },
  warehouseName: { fontSize: 15, fontWeight: "700", color: WHOLESALE_COLORS.text },
  error: { color: T.danger, fontWeight: "700", margin: 16 },
});
