import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGigFavorites } from "@/components/services/GigFavorites";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createDigitalOrder,
  deleteDigitalListing,
  fetchDigitalListing,
  fetchDigitalProviderPortfolio,
  formatDigitalPackagePrice,
  formatDigitalStartingPrice,
  startDigitalServicesConversation,
  updateDigitalListing,
  type DigitalListing,
  type DigitalPackage,
  type DigitalPortfolioProject,
  type DigitalReview,
} from "@/lib/digitalServicesApi";
import { reportContent } from "@/lib/engagementApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const TIER_ORDER = ["basic", "standard", "premium"];
const TIER_LABEL: Record<string, string> = {
  basic: "Basic",
  standard: "Standard",
  premium: "Premium",
};

export default function DigitalServiceDetailScreen() {
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Number(params.id);
  const { favorites, toggleFavorite } = useGigFavorites();

  const [listing, setListing] = useState<DigitalListing | null>(null);
  const [packages, setPackages] = useState<DigitalPackage[]>([]);
  const [reviews, setReviews] = useState<DigitalReview[]>([]);
  const [portfolio, setPortfolio] = useState<DigitalPortfolioProject[]>([]);
  const [selectedPkgId, setSelectedPkgId] = useState<number | null>(null);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [requirements, setRequirements] = useState("");
  const [ordering, setOrdering] = useState(false);
  const submitting = React.useRef(false);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1) {
      setError("Not found");
      setListing(null);
      return;
    }
    setError(null);
    try {
      const data = await fetchDigitalListing(id, { token });
      setListing(data.listing);
      setReviews(data.reviews || []);
      const sorted = [...data.packages].sort(
        (a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier),
      );
      setPackages(sorted);
      setSelectedPkgId((prev) => {
        if (prev && sorted.some((p) => p.id === prev)) return prev;
        const mid = sorted.find((p) => p.tier === "basic") || sorted[0];
        return mid?.id ?? null;
      });
      const sellerId = Number(data.listing.sellerId);
      if (Number.isFinite(sellerId) && sellerId > 0) {
        try {
          const projects = await fetchDigitalProviderPortfolio(sellerId, { token });
          setPortfolio(projects);
        } catch {
          setPortfolio([]);
        }
      } else {
        setPortfolio([]);
      }
    } catch (e: any) {
      const detail = e?.message || "Not found";
      setError(
        user?.isSuperAdmin
          ? detail
          : t("services_listingUnavailable") || "This service is unavailable.",
      );
      setListing(null);
      setPackages([]);
      setReviews([]);
      setPortfolio([]);
    }
  }, [id, token, user?.isSuperAdmin, t]);

  useEffect(() => {
    setLoading(true);
    setGalleryIndex(0);
    setReviewOpen(false);
    setRequirements("");
    void load().finally(() => setLoading(false));
  }, [load]);

  const selected = useMemo(
    () => packages.find((p) => p.id === selectedPkgId) || null,
    [packages, selectedPkgId],
  );

  const gallery = useMemo(() => {
    if (!listing) return [] as string[];
    const cover = listing.coverImage?.trim();
    const extras = (listing.gallery || []).map((u) => String(u || "").trim()).filter(Boolean);
    const all = [cover, ...extras].filter(Boolean) as string[];
    return [...new Set(all)];
  }, [listing]);

  const portfolioThumbs = useMemo(() => {
    const imgs: { uri: string; title: string; id: number }[] = [];
    for (const p of portfolio) {
      for (const uri of p.images || []) {
        if (uri) imgs.push({ uri, title: p.title, id: p.id });
        if (imgs.length >= 4) return imgs;
      }
    }
    return imgs;
  }, [portfolio]);

  const isOwner =
    !!token &&
    !!listing &&
    user?.id != null &&
    Number(listing.sellerId) === Number(user.id);

  const favorited = !!favorites[id];
  const startingPrice = listing ? formatDigitalStartingPrice(listing) : null;
  const verified =
    !!listing?.sellerLevel &&
    !/new/i.test(String(listing.sellerLevel)) &&
    Number(listing.sellerCompletedOrders || 0) > 0;

  function ownerErrorMessage(err: any, fallback: string) {
    if (user?.isSuperAdmin || isOwner) return err?.message || fallback;
    return t("services_genericError") || "Something went wrong. Please try again.";
  }

  function confirmDelete() {
    if (!token || !listing) return;
    Alert.alert(
      t("common_delete") || "Delete",
      t("services_confirmDeleteGig") ||
        `Delete “${listing.title}”? This hides it from the marketplace.`,
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("common_delete") || "Delete",
          style: "destructive",
          onPress: () => {
            void deleteDigitalListing(id, { token })
              .then(() => router.replace(("/services/provider/" + String(user?.id || "")) as any))
              .catch((e: any) =>
                Alert.alert(t("common_error") || "Error", ownerErrorMessage(e, "Delete failed")),
              );
          },
        },
      ],
    );
  }

  const copy = {
    fr: ["Votre projet", "Décrivez vos besoins", "Confirmer la commande", "La commande démarre sans paiement dans l’application.", "Vérifiez vos commandes avant de réessayer."],
    ht: ["Pwojè w la", "Dekri sa ou bezwen", "Konfime kòmand lan", "Kòmand lan kòmanse san peman nan aplikasyon an.", "Verifye kòmand ou yo anvan w eseye ankò."],
    es: ["Tu proyecto", "Describe tus necesidades", "Confirmar pedido", "El pedido comienza sin pago en la aplicación.", "Revisa tus pedidos antes de volver a intentarlo."],
    en: ["Your project", "Describe what you need", "Confirm order", "The order starts without an in-app payment.", "Check your orders before trying again."],
  }[lang === "ht" || lang === "fr" || lang === "es" ? lang : "en"];

  function reviewOrder() {
    if (!token) return router.push("/auth/login" as any);
    if (selected && !isOwner && !submitting.current) setReviewOpen(true);
  }

  async function submitOrder() {
    if (!token || !selected || isOwner || submitting.current || !requirements.trim()) return;
    submitting.current = true;
    setOrdering(true);
    try {
      const order = await createDigitalOrder(
        { listingId: id, packageId: selected.id, requirements: requirements.trim() },
        { token },
      );
      if (!order.id) throw new Error("Missing order ID");
      setReviewOpen(false);
      router.replace(`/services/digital/orders/${order.id}` as any);
    } catch {
      Alert.alert(t("common_error") || "Error", copy[4]);
    } finally {
      submitting.current = false;
      setOrdering(false);
    }
  }

  async function onChat() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    const sellerId = Number(listing?.sellerId);
    if (!Number.isFinite(sellerId) || sellerId <= 0) {
      Alert.alert(
        t("services_chatSeller") || "Chat",
        t("services_sellerProfileUnavailable") || "Seller profile is unavailable.",
      );
      return;
    }
    setMessaging(true);
    try {
      const convo = await startDigitalServicesConversation(
        { sellerId, listingId: id },
        { token },
      );
      router.push(`/chat/${convo.id}` as any);
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || "Could not start chat");
    } finally {
      setMessaging(false);
    }
  }

  async function onShare() {
    if (!listing) return;
    const url = `https://flexamarket.com/api/og/services/digital/${listing.id}`;
    try {
      await Share.share({
        message: `${listing.title}${startingPrice ? ` — ${startingPrice}` : ""}\n${url}`,
        url,
      });
    } catch {
      /* ignore */
    }
  }

  const features = Array.isArray(selected?.features) ? selected!.features! : [];
  const stickyPad = Math.max(12, insets.bottom);

  return (
    <ServicesShell
      title={t("services_digitalServices") || "Numérique"}
      scroll={false}
      showBack
      showBottomNav={false}
    >
      <View style={{ flex: 1 }} testID="digital-service-detail">
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28 }}>
          {loading ? (
            <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
          ) : error || !listing ? (
            <Text style={styles.error}>{error || "Not found"}</Text>
          ) : (
            <>
              <View style={styles.crumbRow}>
                <Pressable onPress={() => router.push("/services" as any)} hitSlop={6}>
                  <Feather name="home" size={14} color={T.muted} />
                </Pressable>
                <Text style={styles.crumbSep}>›</Text>
                <Text style={styles.crumb} numberOfLines={1}>
                  {t("services_digitalFeedTitle") || "Services numériques"}
                </Text>
                {listing.category ? (
                  <>
                    <Text style={styles.crumbSep}>›</Text>
                    <Text style={styles.crumb} numberOfLines={1}>
                      {listing.category}
                    </Text>
                  </>
                ) : null}
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => void onShare()} hitSlop={8} style={styles.iconBtn}>
                  <Feather name="share-2" size={18} color={T.ink} />
                </Pressable>
                <Pressable
                  onPress={() => toggleFavorite(id)}
                  hitSlop={8}
                  style={styles.iconBtn}
                  testID="digital-detail-fav"
                >
                  <Feather name="heart" size={18} color={favorited ? T.green : T.ink} />
                </Pressable>
              </View>

              <Text style={styles.title}>{listing.title}</Text>

              <View style={styles.proofRow}>
                {Number(listing.reviewCount) > 0 ? (
                  <Text style={styles.proof}>
                    ★ {(Number(listing.avgRating) || 0).toFixed(1)} ({listing.reviewCount}{" "}
                    {t("services_reviews") || "avis"})
                  </Text>
                ) : (
                  <Text style={styles.proofMuted}>{t("services_newSeller") || "New"}</Text>
                )}
                {Number(listing.sellerCompletedOrders) > 0 ? (
                  <Text style={styles.proof}>
                    · {listing.sellerCompletedOrders} {t("services_ordersCount") || "commandes"}
                  </Text>
                ) : null}
                {verified ? (
                  <Text style={styles.verified}>
                    {" "}
                    · ✓ {t("services_verifiedProvider") || "Prestataire vérifié"}
                  </Text>
                ) : null}
              </View>

              {gallery.length > 0 ? (
                <View style={styles.galleryBlock}>
                  <Image
                    source={{ uri: gallery[Math.min(galleryIndex, gallery.length - 1)] }}
                    resizeMode="contain"
                    style={styles.hero}
                  />
                  {gallery.length > 1 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.thumbsPad}
                    >
                      {gallery.map((uri, idx) => (
                        <Pressable
                          key={`${uri}-${idx}`}
                          onPress={() => setGalleryIndex(idx)}
                          style={[styles.thumb, idx === galleryIndex && styles.thumbOn]}
                        >
                          <Image source={{ uri }} style={styles.thumbImg} />
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : null}
                </View>
              ) : (
                <View style={[styles.hero, styles.heroFallback]}>
                  <Feather name="zap" size={36} color={T.green} />
                </View>
              )}

              <Pressable
                style={styles.sellerCard}
                onPress={() => {
                  const sid = Number(listing.sellerId);
                  if (Number.isFinite(sid) && sid > 0) {
                    router.push(`/services/provider/${sid}` as any);
                  }
                }}
                testID="digital-seller-profile-link"
              >
                {listing.sellerAvatar ? (
                  <Image source={{ uri: listing.sellerAvatar }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback]}>
                    <Feather name="user" size={18} color={T.green} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.sellerNameRow}>
                    <Text style={styles.sellerName} numberOfLines={1}>
                      {listing.sellerName || t("services_digitalServices") || "Seller"}
                    </Text>
                    {verified ? <Feather name="check-circle" size={14} color="#7C3AED" /> : null}
                  </View>
                  <Text style={styles.sellerMeta} numberOfLines={1}>
                    {[listing.sellerLevel || t("services_newSeller") || "New", listing.country]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Feather name="chevron-right" size={20} color={T.green} />
              </Pressable>

              {packages.length > 0 ? (
                <View style={styles.pkgWrap} testID="digital-package-tiers">
                  <View style={styles.tierRow}>
                    {packages.map((pkg) => {
                      const active = pkg.id === selectedPkgId;
                      return (
                        <Pressable
                          key={pkg.id}
                          style={[styles.tierChip, active && styles.tierChipOn]}
                          onPress={() => setSelectedPkgId(pkg.id)}
                          testID={`digital-pkg-${pkg.tier}`}
                        >
                          <Text style={[styles.tierLabel, active && styles.tierLabelOn]}>
                            {TIER_LABEL[pkg.tier] || pkg.tier}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {selected ? (
                    <View style={styles.pkgCard}>
                      <View style={styles.pkgHead}>
                        <Text style={styles.pkgTitle}>{selected.title}</Text>
                        <Text style={styles.pkgPrice}>{formatDigitalPackagePrice(selected)}</Text>
                      </View>
                      {selected.description ? (
                        <Text style={styles.muted}>{selected.description}</Text>
                      ) : null}
                      <View style={styles.metaRow}>
                        <View style={styles.metaItem}>
                          <Feather name="clock" size={14} color={T.muted} />
                          <Text style={styles.meta}>
                            {t("services_delivery") || "Livraison"} : {selected.delivery_days ?? "—"}{" "}
                            {t("services_days") || "jours"}
                          </Text>
                        </View>
                        <View style={styles.metaItem}>
                          <Feather name="refresh-cw" size={14} color={T.muted} />
                          <Text style={styles.meta}>
                            {selected.revisions == null || Number(selected.revisions) < 0
                              ? t("services_unlimitedRevisions") || "Unlimited revisions"
                              : `${selected.revisions} ${t("services_revisions") || "révisions"}`}
                          </Text>
                        </View>
                      </View>
                      {features.length > 0 ? (
                        <View style={{ marginTop: 12, gap: 8 }}>
                          {features.map((f, i) => (
                            <View key={`${f}-${i}`} style={styles.featureRow}>
                              <Feather name="check" size={15} color={T.green} />
                              <Text style={styles.featureText}>{f}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}

                      {!isOwner ? (
                        <View style={styles.pkgActions}>
                          <Pressable
                            style={styles.orderBtnPrimary}
                            onPress={reviewOrder}
                            testID="digital-order-now"
                          >
                            <Feather name="shopping-cart" size={16} color={T.white} />
                            <Text style={styles.orderBtnText}>
                              {t("services_orderNow") || "Commander maintenant"}
                            </Text>
                          </Pressable>
                          <Pressable
                            style={[styles.contactBtn, messaging && { opacity: 0.7 }]}
                            onPress={() => void onChat()}
                            disabled={messaging}
                            testID="digital-chat-fab"
                          >
                            {messaging ? (
                              <ActivityIndicator color={T.green} />
                            ) : (
                              <>
                                <Feather name="message-circle" size={16} color={T.green} />
                                <Text style={styles.contactBtnText}>
                                  {t("services_contactProvider") || "Contacter le prestataire"}
                                </Text>
                              </>
                            )}
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : (
                <>
                  <Text style={styles.section}>{t("services_packages") || "Packages"}</Text>
                  <Text style={styles.muted}>
                    {t("services_noPackagesYet") || "No packages yet."}
                  </Text>
                </>
              )}

              <Text style={styles.section}>
                {t("services_aboutThisService") || "À propos de ce service"}
              </Text>
              <Text style={styles.body}>
                {listing.description?.trim() || t("services_noDescription") || "No description provided."}
              </Text>

              <View style={styles.sectionHead}>
                <Text style={styles.section}>
                  {t("services_portfolio") || "Portfolio"}
                  {portfolio.length ? ` (${portfolio.length})` : ""}
                </Text>
                {Number(listing.sellerId) > 0 ? (
                  <Pressable
                    onPress={() => router.push(`/services/provider/${listing.sellerId}` as any)}
                  >
                    <Text style={styles.seeAll}>{t("services_seeAll") || "Voir tout"} ›</Text>
                  </Pressable>
                ) : null}
              </View>
              {portfolioThumbs.length === 0 ? (
                <Text style={styles.muted}>{t("services_noPortfolio") || "No portfolio yet."}</Text>
              ) : (
                <View style={styles.portfolioGrid}>
                  {portfolioThumbs.map((p, idx) => (
                    <View key={`${p.id}-${idx}`} style={styles.portfolioCell}>
                      <Image source={{ uri: p.uri }} style={styles.portfolioImg} />
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.sectionHead}>
                <Text style={styles.section}>
                  {t("services_clientReviews") || "Avis des clients"}
                  {Number(listing.reviewCount) > 0 ? ` (${listing.reviewCount})` : ""}
                </Text>
              </View>
              {reviews.length === 0 ? (
                <Text style={styles.muted} testID="digital-no-reviews">
                  {t("services_noReviews") || "No reviews yet."}
                </Text>
              ) : (
                reviews.slice(0, 6).map((r) => (
                  <View key={r.id} style={styles.reviewCard} testID={`digital-review-${r.id}`}>
                    <View style={styles.reviewTop}>
                      <Text style={styles.reviewHead}>
                        {r.reviewerName || t("services_buyer") || "Buyer"}
                      </Text>
                      <Text style={styles.reviewStars}>★ {r.rating.toFixed(1)}</Text>
                      {token ? (
                        <Pressable
                          testID={`digital-review-report-${r.id}`}
                          hitSlop={8}
                          onPress={() =>
                            Alert.alert(
                              t("services_reportReview") || "Report review",
                              t("services_reportReviewBody") ||
                                "Report this review as inappropriate?",
                              [
                                { text: t("common_cancel") || "Cancel", style: "cancel" },
                                {
                                  text: t("common_report") || "Report",
                                  style: "destructive",
                                  onPress: () =>
                                    void reportContent(
                                      {
                                        targetType: "digital_review",
                                        targetId: r.id,
                                        reason: "Inappropriate digital service review",
                                      },
                                      token,
                                    )
                                      .then(() =>
                                        Alert.alert(
                                          t("services_reported") || "Reported",
                                          t("services_reportedBody") ||
                                            "Thanks — moderators will review.",
                                        ),
                                      )
                                      .catch((e: unknown) =>
                                        Alert.alert(
                                          t("services_reportFailed") || "Report failed",
                                          e instanceof Error ? e.message : "Try again",
                                        ),
                                      ),
                                },
                              ],
                            )
                          }
                        >
                          <Feather name="flag" size={14} color={T.muted} />
                        </Pressable>
                      ) : null}
                    </View>
                    {r.createdAt ? (
                      <Text style={styles.reviewDate}>
                        {new Date(r.createdAt).toLocaleDateString()}
                      </Text>
                    ) : null}
                    {r.comment ? <Text style={styles.muted}>{r.comment}</Text> : null}
                  </View>
                ))
              )}

              {isOwner && listing.status === "draft" ? (
                <Pressable
                  testID="digital-publish-gig"
                  style={[styles.publishBtn, publishing && { opacity: 0.6 }]}
                  disabled={publishing}
                  onPress={async () => {
                    setPublishing(true);
                    setError(null);
                    try {
                      await updateDigitalListing(id, { status: "published" }, { token });
                      await load();
                    } catch (e: any) {
                      setError(e?.message || "Could not publish");
                    } finally {
                      setPublishing(false);
                    }
                  }}
                >
                  {publishing ? (
                    <ActivityIndicator color={T.white} />
                  ) : (
                    <Text style={styles.publishText}>
                      {t("services_publishGigCta") || "Publish gig"}
                    </Text>
                  )}
                </Pressable>
              ) : null}

            </>
          )}
        </ScrollView>

        <Modal visible={reviewOpen && !!selected} transparent animationType="slide"
          onRequestClose={() => { if (!ordering) setReviewOpen(false); }}>
          <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : "height"}>
            <ScrollView keyboardShouldPersistTaps="handled" style={styles.sheet}
              contentContainerStyle={{ padding: 20, paddingBottom: 20 + stickyPad, gap: 14 }}>
              <View style={styles.pkgHead}>
                <Text style={styles.section}>{copy[0]}</Text>
                <Pressable hitSlop={12} disabled={ordering} onPress={() => setReviewOpen(false)}
                  accessibilityLabel={t("common_cancel") || "Cancel"}>
                  <Feather name="x" size={22} color={T.ink} />
                </Pressable>
              </View>
              {selected && <View style={styles.pkgCard}>
                <Text style={styles.body}>{selected.title}</Text>
                <Text style={styles.pkgPrice}>{formatDigitalPackagePrice(selected)}</Text>
                <Text style={styles.meta}>{selected.delivery_days} {t("services_days") || "jours"}</Text>
              </View>}
              <TextInput multiline maxLength={4000} value={requirements} editable={!ordering}
                placeholder={copy[1]} accessibilityLabel={copy[1]} onChangeText={setRequirements}
                style={styles.brief} placeholderTextColor={T.muted} />
              <Text style={styles.muted}>{copy[3]}</Text>
              <Pressable testID="digital-confirm-order" disabled={ordering || !requirements.trim()}
                style={[styles.orderBtnPrimary, (ordering || !requirements.trim()) && { opacity: 0.55 }]}
                onPress={submitOrder}>
                {ordering ? <ActivityIndicator color={T.white} /> : <Text style={styles.orderBtnText}>{copy[2]}</Text>}
              </Pressable>
            </ScrollView>
          </KeyboardAvoidingView>
        </Modal>
        {!loading && listing ? (
          isOwner ? (
            <View
              style={[styles.stickyBar, styles.ownerBar, { paddingBottom: stickyPad }]}
              testID="digital-owner-actions"
            >
              <Pressable
                style={styles.ownerEditBtn}
                onPress={() => router.push(`/services/digital/sell?id=${id}` as any)}
                testID="digital-owner-edit"
              >
                <Feather name="edit-2" size={16} color={T.white} />
                <Text style={styles.orderBtnText}>{t("common_edit") || "Edit"}</Text>
              </Pressable>
              <Pressable
                style={styles.ownerDeleteBtn}
                onPress={confirmDelete}
                testID="digital-owner-delete"
              >
                <Feather name="trash-2" size={16} color="#b91c1c" />
                <Text style={styles.ownerDeleteText}>{t("common_delete") || "Delete"}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={[styles.stickyBar, { paddingBottom: stickyPad }]} testID="digital-sticky-order">
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.stickyFrom}>
                  {t("services_fromPrice") || "À partir de"}{" "}
                  <Text style={styles.stickyPrice}>
                    {selected ? formatDigitalPackagePrice(selected) : startingPrice || "—"}
                  </Text>
                </Text>
                {selected ? (
                  <Text style={styles.stickyMeta} numberOfLines={1}>
                    {selected.delivery_days ?? "—"}j ·{" "}
                    {selected.revisions == null || Number(selected.revisions) < 0
                      ? "∞"
                      : selected.revisions}{" "}
                    {t("services_revisions") || "révisions"}
                  </Text>
                ) : null}
              </View>
              <Pressable style={styles.stickyCta} onPress={selected ? reviewOrder : onChat} disabled={messaging} testID="digital-sticky-cta">
                <Text style={[styles.orderBtnText, { textAlign: "center" }]}>{selected ? t("services_orderNow") || "Commander" : t("services_chatSeller") || "Chat"}</Text>
              </Pressable>
            </View>
          )
        ) : null}
      </View>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  error: { color: "#b91c1c", marginTop: 16, fontSize: 13 },
  crumbRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 12,
    flexWrap: "wrap",
  },
  crumb: { fontSize: 12, color: T.muted, fontWeight: "600", maxWidth: 120 },
  crumbSep: { color: T.muted, fontSize: 12 },
  iconBtn: { padding: 6 },
  title: {
    fontSize: 22,
    fontWeight: "900",
    color: T.ink,
    letterSpacing: -0.3,
    lineHeight: 28,
    marginBottom: 8,
  },
  proofRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginBottom: 14 },
  proof: { fontSize: 13, fontWeight: "700", color: T.ink },
  proofMuted: { fontSize: 13, fontWeight: "600", color: T.muted },
  verified: { fontSize: 13, fontWeight: "800", color: T.green },
  galleryBlock: { marginBottom: 16 },
  hero: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 16,
    backgroundColor: T.blushSoft,
  },
  heroFallback: { alignItems: "center", justifyContent: "center", marginBottom: 16 },
  thumbsPad: { gap: 8, paddingTop: 10 },
  thumb: {
    width: 64,
    height: 48,
    borderRadius: 8,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
  },
  thumbOn: { borderColor: T.green },
  thumbImg: { width: "100%", height: "100%" },
  sellerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 18,
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
  },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: T.blushSoft },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  sellerNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sellerName: { fontSize: 15, fontWeight: "800", color: T.ink, maxWidth: 160 },
  sellerMeta: { fontSize: 12, color: T.muted, marginTop: 2 },
  online: { fontSize: 11, color: T.green, fontWeight: "700", marginTop: 3 },
  followBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: T.green,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  followText: { color: T.green, fontWeight: "800", fontSize: 12 },
  section: { marginTop: 16, marginBottom: 8, fontSize: 18, fontWeight: "900", color: T.ink },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  seeAll: { color: T.green, fontWeight: "800", fontSize: 13 },
  body: { fontSize: 15, lineHeight: 24, color: T.ink, marginBottom: 8 },
  muted: { color: T.muted, fontSize: 13, lineHeight: 18 },
  pkgWrap: { marginTop: 12, marginBottom: 8 },
  tierRow: {
    flexDirection: "row",
    backgroundColor: T.blushSoft,
    borderRadius: 12,
    padding: 4,
    gap: 4,
    marginBottom: 10,
  },
  tierChip: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  tierChipOn: { backgroundColor: T.green },
  tierLabel: { fontSize: 13, fontWeight: "800", color: T.ink, textTransform: "capitalize" },
  tierLabelOn: { color: T.white },
  pkgCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 14,
  },
  pkgHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 8,
  },
  pkgTitle: { flex: 1, fontWeight: "800", color: T.ink, fontSize: 15 },
  pkgPrice: { fontWeight: "900", color: T.green, fontSize: 18 },
  metaRow: { gap: 8, marginTop: 10 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  meta: { fontSize: 12, color: T.muted, fontWeight: "600" },
  featureRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  featureText: { flex: 1, fontSize: 13, color: T.ink },
  pkgActions: { marginTop: 14, gap: 10 },
  orderBtnPrimary: {
    backgroundColor: T.green,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  orderBtnText: { color: T.white, fontWeight: "900", fontSize: 15 },
  contactBtn: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: T.green,
    paddingVertical: 13,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
    backgroundColor: T.white,
  },
  contactBtnText: { color: T.green, fontWeight: "800", fontSize: 14 },
  trustGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 18,
    marginBottom: 8,
    gap: 10,
  },
  trustItem: {
    width: "47%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.blushSoft,
    borderRadius: 12,
    padding: 12,
  },
  trustLabel: { flex: 1, fontSize: 12, fontWeight: "700", color: T.ink },
  portfolioGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  portfolioCell: {
    width: "48%",
    aspectRatio: 1.3,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: T.blushSoft,
  },
  portfolioImg: { width: "100%", height: "100%" },
  reviewCard: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    marginBottom: 8,
  },
  reviewTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  reviewHead: { flex: 1, fontWeight: "800", color: T.ink, fontSize: 13 },
  reviewStars: { fontWeight: "800", color: T.ink, fontSize: 13 },
  reviewDate: { color: T.muted, fontSize: 11, marginTop: 2, marginBottom: 4 },
  publishBtn: {
    marginTop: 16,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  publishText: { color: T.white, fontWeight: "800", fontSize: 14 },
  banner: {
    marginTop: 12,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.35)",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
  },
  bannerText: { color: T.ink, fontSize: 12, lineHeight: 17 },
  overlay: { flex: 1, backgroundColor: "rgba(0,24,18,0.46)", justifyContent: "flex-end" },
  sheet: { flexGrow: 0, maxHeight: "90%", borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: T.white },
  brief: { borderWidth: 1, borderColor: T.line, borderRadius: 12, padding: 14, minHeight: 112, color: T.ink, textAlignVertical: "top" },
  stickyBar: {
    paddingHorizontal: 14,
    paddingTop: 10,
    backgroundColor: T.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  stickyFrom: { fontSize: 12, color: T.muted, fontWeight: "600" },
  stickyPrice: { fontSize: 16, color: T.ink, fontWeight: "900" },
  stickyMeta: { fontSize: 11, color: T.muted, marginTop: 2 },
  stickyCta: {
    maxWidth: "58%",
    backgroundColor: T.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ownerBar: { gap: 10 },
  ownerEditBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: T.green,
    borderRadius: 14,
    paddingVertical: 14,
  },
  ownerDeleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  ownerDeleteText: { color: "#b91c1c", fontWeight: "800", fontSize: 14 },
});
