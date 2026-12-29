import { DigitalSafetyActions } from "@/components/DigitalSafetyActions";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGigFavorites } from "@/components/services/GigFavorites";
import { ServicesShell } from "@/components/services/ServicesShell";
import { ChatKeyboardFrame } from "@/components/chat/ChatKeyboardFrame";
import { ensureFocusedInputVisible } from "@/components/KeyboardAwareScrollViewCompat";
import { stageServiceDraft } from "@/lib/serviceChatDraft";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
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
import {
  digitalCountNoun,
  localizeDigitalPackageText,
} from "@/lib/digitalServiceDetailCopy";
import { reportContent } from "@/lib/engagementApi";
import { clampGalleryIndex } from "@/lib/galleryNav";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

const TIER_ORDER = ["basic", "standard", "premium"];
const TIER_LABEL: Record<string, string> = {
  basic: "Basic",
  standard: "Standard",
  premium: "Premium",
};

export default function DigitalServiceDetailScreen() {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Number(params.id);
  const { favorites, toggleFavorite } = useGigFavorites();

  const [listing, setListing] = useState<DigitalListing | null>(null);
  const [packages, setPackages] = useState<DigitalPackage[]>([]);
  const [reviews, setReviews] = useState<DigitalReview[]>([]);
  const [portfolio, setPortfolio] = useState<DigitalPortfolioProject[]>([]);
  const [selectedPkgId, setSelectedPkgId] = useState<number | null>(null);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [galleryWidth, setGalleryWidth] = useState(0);
  const galleryRef = useRef<ScrollView>(null);
  const galleryWidthRef = useRef(0);
  const galleryIndexRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const requirementsRef = useRef<TextInput>(null);
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      if (requirementsRef.current?.isFocused()) ensureFocusedInputVisible(scrollRef, contentRef, requirementsRef);
    });
    return () => sub.remove();
  }, []);
  const [requirements, setRequirements] = useState("");
  useEffect(() => setRequirements(""), [id, user?.id]);
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);

  const load = useCallback(async () => {
    if (!Number.isInteger(id) || id < 1) {
      setError(tr("Not found"));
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
      const detail = e?.message || tr("Not found");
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
    galleryIndexRef.current = 0;
    galleryRef.current?.scrollTo({ x: 0, y: 0, animated: false });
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

  const showGalleryPhoto = useCallback((index: number, fromPager = false) => {
    const next = clampGalleryIndex(index, gallery.length);
    galleryIndexRef.current = next;
    setGalleryIndex(next);
    const width = galleryWidthRef.current || winW;
    if (!fromPager && width > 0) {
      galleryRef.current?.scrollTo({ x: next * width, y: 0, animated: true });
    }
  }, [gallery.length, winW]);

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

  const orderNotice = {
    fr: ["Commande indisponible", "Les commandes et paiements numériques sont désactivés dans l’application. Vous pouvez poser vos questions au prestataire."],
    ht: ["Kòmand pa disponib", "Kòmand ak peman pou sèvis dijital yo dezaktive nan aplikasyon an. Ou ka poze founisè a kesyon."],
    es: ["Pedido no disponible", "Los pedidos y pagos digitales están desactivados en la aplicación. Puedes consultar al proveedor."],
    en: ["Ordering unavailable", "Checkout is disabled for digital services in the app. You can ask the provider about the service."],
  }[lang === "ht" || lang === "fr" || lang === "es" ? lang : "en"];

  function onOrderBlocked() {
    Alert.alert(orderNotice[0], orderNotice[1]);
  }

  async function onChat() {
    if (messaging) return;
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
      if (user?.id) stageServiceDraft(Number(user.id), Number(convo.id), requirements.trim());
      router.push(`/chat/${convo.id}` as any);
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || tr("Could not start chat"));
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
  const stickyPad = 12;

  return (
    <ServicesShell
      title={t("services_digitalServices") || "Numérique"}
      scroll={false}
      showBack
      hideHeader
      showBottomNav={false}
    >
      <ChatKeyboardFrame top={0} bottom={insets.bottom} reserveBottomOnIOS backgroundColor="#fff">
      <View style={{ flex: 1, backgroundColor: "#fff" }} testID="digital-service-detail">
        <View style={[styles.detailTop, { paddingTop: insets.top + 6, backgroundColor: "#008F5B" }]}>
          <Pressable accessibilityLabel={tr("Back")} onPress={() => router.back()} style={styles.detailIcon} accessibilityRole="button">
            <Feather name="arrow-left" size={22} color="#fff" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.detailTopTitle, { color: "#fff", textAlign: "center" }]} numberOfLines={1}>
              {t("services_serviceDetail") || "Détail du service"}
            </Text>
            {isOwner ? (
              <Text style={{ color: "rgba(255,255,255,0.82)", textAlign: "center", fontSize: 11, fontWeight: "700" }}>
                {t("services_navMyServices") || "Mes services"}
              </Text>
            ) : null}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Save to favorites")} onPress={() => toggleFavorite(id)} style={styles.detailIcon} testID="digital-detail-fav">
            <Feather name="heart" size={20} color="#fff" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Share")} onPress={() => void onShare()} style={styles.detailIcon}>
            <Feather name="share-2" size={20} color="#fff" />
          </Pressable>
        </View>
        <ScrollView ref={scrollRef} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 28 }}>
          <View ref={contentRef} collapsable={false}>
          {loading ? (
            <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
          ) : error || !listing ? (
            <Text style={styles.error}>{error || tr("Not found")}</Text>
          ) : (
            <>
              {isOwner && listing.status === "rejected" && <View style={{backgroundColor:"#FEF2F2",borderRadius:12,padding:12,gap:4, marginHorizontal: 16}}><Text style={{color:"#991B1B",fontWeight:"800"}}>{t("rejected") || "Rejected"}</Text>{listing.rejectionReason && <Text style={{color:"#991B1B"}}>{listing.rejectionReason}</Text>}</View>}

              {gallery.length > 0 ? (
                <View style={styles.galleryBlock} testID="digital-service-gallery">
                  <View
                    onLayout={(event) => {
                      const width = Math.round(event.nativeEvent.layout.width);
                      if (width > 0 && width !== galleryWidthRef.current) {
                        galleryWidthRef.current = width;
                        setGalleryWidth(width);
                        requestAnimationFrame(() => {
                          galleryRef.current?.scrollTo({
                            x: galleryIndexRef.current * width,
                            y: 0,
                            animated: false,
                          });
                        });
                      }
                    }}
                  >
                    <ScrollView
                      ref={galleryRef}
                      horizontal
                      pagingEnabled
                      nestedScrollEnabled
                      directionalLockEnabled
                      disableIntervalMomentum
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      testID="digital-service-gallery-pager"
                      onMomentumScrollEnd={(event: NativeSyntheticEvent<NativeScrollEvent>) => {
                        const width = Math.max(1, galleryWidthRef.current || winW);
                        const page = Math.round(event.nativeEvent.contentOffset.x / width);
                        showGalleryPhoto(page, true);
                      }}
                    >
                      {gallery.map((uri, idx) => (
                        <Image
                          key={`${uri}-${idx}`}
                          source={{ uri }}
                          resizeMode="cover"
                          style={[styles.hero, { width: galleryWidth || winW }]}
                        />
                      ))}
                    </ScrollView>
                  </View>
                  {gallery.length > 1 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.thumbsPad}
                    >
                      {gallery.map((uri, idx) => (
                        <Pressable accessibilityRole="button" accessibilityLabel={tr("Open photo")}
                          key={`${uri}-${idx}`}
                          onPress={() => showGalleryPhoto(idx)}
                          style={[styles.thumb, idx === galleryIndex && styles.thumbOn]}
                          testID={`digital-service-gallery-thumb-${idx}`}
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
                    {verified ? <Feather name="check-circle" size={16} color={T.green} /> : null}
                  </View>
                  <Text style={styles.sellerMeta} numberOfLines={1}>
                    {Number(listing.reviewCount) > 0
                      ? `★ ${(Number(listing.avgRating) || 0).toFixed(1)} (${listing.reviewCount} ${t("services_reviews") || "avis"})`
                      : t("services_noReviews") || "Pas encore d'avis"}
                  </Text>
                </View>
                <Feather name="chevron-right" size={20} color={T.green} />
              </Pressable>

              <View style={styles.detailPad}>
                <Text style={styles.listingLead}>{listing.title}</Text>
                {startingPrice ? (
                  <Text style={styles.priceLine}>
                    {t("services_fromPrice") || "À partir de"} {startingPrice}
                  </Text>
                ) : null}
                {listing.category ? (
                  <View style={styles.tagRow}>
                    <Text style={styles.tag}>{listing.category}</Text>
                  </View>
                ) : null}
                {!isOwner ? (
                  <View style={styles.actionRow}>
                    <Pressable style={styles.contactFill} onPress={() => void onChat()} disabled={messaging} testID="digital-chat-fab">
                      <Feather name="message-circle" size={16} color="#fff" />
                      <Text style={styles.orderBtnText}>{t("services_contactShort") || "Contacter"}</Text>
                    </Pressable>
                    <Pressable style={styles.orderOutline} onPress={onOrderBlocked} testID="digital-order-now">
                      <Feather name="shopping-bag" size={16} color={T.green} />
                      <Text style={styles.orderOutlineText}>{t("services_orderCta") || "Commander"}</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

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
                        <Text style={styles.muted}>
                          {localizeDigitalPackageText(selected.description, lang)}
                        </Text>
                      ) : null}
                      <View style={styles.metaRow}>
                        <View style={styles.metaItem}>
                          <Feather name="clock" size={14} color={T.muted} />
                          <Text style={styles.meta}>
                            {t("services_delivery") || "Livraison"} : {selected.delivery_days ?? "—"}{" "}
                            {digitalCountNoun(
                              Number(selected.delivery_days),
                              t("services_day") || "jour",
                              t("services_days") || "jours",
                            )}
                          </Text>
                        </View>
                        <View style={styles.metaItem}>
                          <Feather name="refresh-cw" size={14} color={T.muted} />
                          <Text style={styles.meta}>
                            {selected.revisions == null || Number(selected.revisions) < 0
                              ? t("services_unlimitedRevisions") || "Unlimited revisions"
                              : `${selected.revisions} ${digitalCountNoun(
                                  Number(selected.revisions),
                                  t("services_revision") || "révision",
                                  t("services_revisions") || "révisions",
                                )}`}
                          </Text>
                        </View>
                      </View>
                      {features.length > 0 ? (
                        <View style={{ marginTop: 12, gap: 8 }}>
                          {features.map((f, i) => (
                            <View key={`${f}-${i}`} style={styles.featureRow}>
                              <Feather name="check" size={15} color={T.green} />
                              <Text style={styles.featureText}>
                                {localizeDigitalPackageText(f, lang)}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}

                      {!isOwner ? (
                        <View style={styles.pkgActions}>
                          <TextInput
                            ref={requirementsRef}
                            onFocus={() => ensureFocusedInputVisible(scrollRef, contentRef, requirementsRef)}
                            testID="digital-order-requirements"
                            placeholder={t("uiBrief")}
                            accessibilityLabel={t("uiBrief")}
                            style={styles.brief}
                            multiline
                            maxLength={1500}
                            editable={!messaging}
                            value={requirements}
                            onChangeText={setRequirements}
                          />
                          <Pressable
                            style={[styles.orderBtnPrimary, messaging && { opacity: 0.7 }]}
                            onPress={() => void onChat()}
                            disabled={messaging}
                          >
                            {messaging ? (
                              <ActivityIndicator color={T.white} />
                            ) : (
                              <>
                                <Feather name="message-circle" size={16} color={T.white} />
                                <Text style={styles.orderBtnText}>
                                  {t("services_contactProvider") || "Contacter le prestataire"}
                                </Text>
                              </>
                            )}
                          </Pressable>
                          <Pressable style={styles.orderInfo} onPress={onOrderBlocked} testID="digital-order-now">
                            <Feather name="info" size={15} color={T.muted} />
                            <Text style={styles.muted}>{orderNotice[0]}</Text>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : (
                <>
                  <Text style={styles.section}>{t("services_packages") || "Packages"}</Text>
                  <Text style={styles.emptyNote}>
                    {t("services_noPackagesYet") || "No packages yet."}
                  </Text>
                </>
              )}

              <Text style={styles.section}>
                {t("services_about") || "À propos"}
              </Text>
              <Text style={styles.body}>
                {(() => {
                  const text = listing.description?.trim() || t("services_noDescription") || "No description provided.";
                  if (aboutOpen || text.length <= 180) return text;
                  return `${text.slice(0, 180).trim()}…`;
                })()}
              </Text>
              {(listing.description || "").trim().length > 180 ? (
                <Pressable onPress={() => setAboutOpen((v) => !v)}>
                  <Text style={styles.seeAll}>
                    {aboutOpen ? t("services_seeLess") || "Voir moins" : t("services_seeMore") || "Voir plus"}
                  </Text>
                </Pressable>
              ) : null}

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
                <Text style={styles.emptyNote}>{t("services_noPortfolio") || "Aucun portfolio pour le moment."}</Text>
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
                  {t("services_clientReviews") || "Commentaires clients"}
                  {Number(listing.reviewCount) > 0 ? ` (${listing.reviewCount})` : ""}
                </Text>
              </View>
              {reviews.length === 0 ? (
                <Text style={styles.emptyNote} testID="digital-no-reviews">
                  {t("services_noReviews") || "Aucun avis pour le moment."}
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
                        <Pressable accessibilityRole="button" accessibilityLabel={tr("Report")}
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
                                          e instanceof Error ? e.message : tr("Try again"),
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
                      setError(e?.message || tr("Could not publish"));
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
          {listing && !isOwner ? <DigitalSafetyActions sellerId={Number(listing.sellerId)} listingId={id} /> : null}
          </View>
        </ScrollView>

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
              <Pressable style={styles.stickyChat} onPress={() => void onChat()} disabled={messaging} testID="digital-sticky-cta">
                <Feather name="message-circle" size={16} color={T.green} />
                <Text style={styles.stickyChatText}>{t("services_chat") || "Chat"}</Text>
              </Pressable>
              <Pressable style={styles.stickyOrder} onPress={onOrderBlocked} testID="digital-order-now">
                <Feather name="shopping-bag" size={16} color="#fff" />
                <Text style={styles.orderBtnText}>{t("services_orderCta") || "Commander"}</Text>
              </Pressable>
            </View>
          )
        ) : null}
      </View>
      </ChatKeyboardFrame>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  error: { color: "#b91c1c", marginTop: 16, fontSize: 13, paddingHorizontal: 16 },
  detailTop: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 8,
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5E7EB",
  },
  detailIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  detailTopTitle: { flex: 1, textAlign: "center", fontSize: 16, fontWeight: "800", color: T.ink },
  detailPad: { paddingHorizontal: 16, gap: 10, marginBottom: 8 },
  listingLead: { fontSize: 15, lineHeight: 22, color: T.ink, fontWeight: "600" },
  priceLine: { fontSize: 18, fontWeight: "900", color: T.green },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: {
    backgroundColor: "#F3F4F6",
    color: "#374151",
    overflow: "hidden",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    fontWeight: "700",
  },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  contactFill: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: T.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  orderOutline: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: T.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  orderOutlineText: { color: T.green, fontWeight: "800", fontSize: 14 },
  stickyChat: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  stickyChatText: { color: T.green, fontWeight: "800", fontSize: 14 },
  stickyOrder: {
    flex: 1.2,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: T.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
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
  galleryBlock: { marginBottom: 12 },
  hero: {
    width: "100%",
    aspectRatio: 16 / 10,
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
    marginBottom: 8,
    marginHorizontal: 16,
    paddingVertical: 8,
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
  section: { marginTop: 16, marginBottom: 8, marginHorizontal: 16, fontSize: 18, fontWeight: "900", color: T.ink },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
  },
  seeAll: { color: T.green, fontWeight: "800", fontSize: 13, marginHorizontal: 16 },
  body: { fontSize: 15, lineHeight: 24, color: T.ink, marginBottom: 8, paddingHorizontal: 16 },
  muted: { color: T.muted, fontSize: 13, lineHeight: 18 },
  emptyNote: {
    color: T.muted,
    fontSize: 13,
    lineHeight: 18,
    marginHorizontal: 16,
    marginBottom: 8,
  },
  pkgWrap: { marginTop: 12, marginBottom: 8, marginHorizontal: 16 },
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
  brief: { minHeight: 88, maxHeight: 160, textAlignVertical: "top", color: T.ink, borderWidth: 1, borderColor: T.line, padding: 12, borderRadius: 12 },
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
  orderInfo: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, paddingVertical: 8 },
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
    minHeight: 48, maxWidth: "55%", justifyContent: "center",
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
