import { DigitalSafetyActions } from "@/components/DigitalSafetyActions";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { DigitalMarketplaceCard } from "@/components/services/DigitalMarketplaceCard";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useGigFavorites } from "@/components/services/GigFavorites";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  deleteDigitalListing,
  fetchDigitalListings,
  fetchDigitalProviderPortfolio,
  fetchDigitalProviderProfile,
  fetchDigitalProviderReviews,
  formatDigitalStartingPrice,
  startDigitalServicesConversation,
  updateDigitalListing,
  updateDigitalProviderCover,
  type DigitalListing,
  type DigitalPortfolioProject,
  type DigitalProviderProfile,
  type DigitalReview,
} from "@/lib/digitalServicesApi";
import { reportContent } from "@/lib/engagementApi";
import {
  presentPhotoSourceMenu,
  uploadPickedPhoto,
} from "@/lib/nativePhotoPicker";

const C = {
  green: "#00583B",
  greenSoft: "#EAF5EF",
  ink: "#101020",
  muted: "#626877",
  border: "#DFE4E8",
  white: "#FFFFFF",
  light: "#F7FAF8",
};

type TabKey = "services" | "about" | "reviews" | "portfolio";

function levelLabel(level: string | null | undefined, t: (k: string) => string): string {
  const l = String(level || "New");
  if (l === "New" || l === "Nouveau") return t("services_gigStatusNew") || "Nouveau";
  if (l.toLowerCase().includes("top") || l.toLowerCase().includes("pro")) {
    return t("services_badgePro") || "Professionnel";
  }
  if (l.toLowerCase().includes("verif")) return t("services_verified") || "Vérifié";
  return l;
}

export default function DigitalProviderProfileScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const serviceColumns = width >= 900 ? 3 : 2;
  const serviceGap = 10;
  const serviceCardWidth = Math.floor((width - 32 - serviceGap * (serviceColumns - 1)) / serviceColumns);
  const params = useLocalSearchParams<{ id?: string; tab?: string }>();
  const routeKey = String(params.id || "").trim();
  const initialTab = (String(params.tab || "services") as TabKey) || "services";
  const { providerFavorites, toggleProviderFavorite } = useGigFavorites();

  const [profile, setProfile] = useState<DigitalProviderProfile | null>(null);
  const [gigs, setGigs] = useState<DigitalListing[]>([]);
  const [projects, setProjects] = useState<DigitalPortfolioProject[]>([]);
  const [reviews, setReviews] = useState<DigitalReview[]>([]);
  const [distribution, setDistribution] = useState<Record<string, number>>({});
  const [avgRating, setAvgRating] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [tab, setTab] = useState<TabKey>(
    ["services", "about", "reviews", "portfolio"].includes(initialTab) ? initialTab : "services",
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const coverUploadLock = useRef(false);
  const [lightboxUri, setLightboxUri] = useState<string | null>(null);

  const providerId = Number(profile?.userId) || Number(routeKey) || 0;
  const isOwner = !!(profile?.isOwner || (user?.id && providerId > 0 && Number(user.id) === providerId));
  const favorited = providerId > 0 ? !!providerFavorites[providerId] : false;
  const coverH = Math.round(width / 2.6);
  const canCreateService = isOwner && !!token;

  useEffect(() => {
    const next = String(params.tab || "");
    if (next === "services" || next === "about" || next === "reviews" || next === "portfolio") {
      setTab(next);
    }
  }, [params.tab]);

  const load = useCallback(async () => {
    if (!routeKey) {
      setError("Invalid provider");
      setProfile(null);
      return;
    }
    setError(null);
    try {
      const p = await fetchDigitalProviderProfile(routeKey, { token });
      const sid = Number(p.userId);
      const [listings, rev, folio] = await Promise.all([
        fetchDigitalListings(
          { sellerId: sid, limit: 40, ...(p.isOwner ? { mine: true } : {}) },
          { token },
        ),
        fetchDigitalProviderReviews(sid, { token }).catch(() => ({
          avgRating: 0,
          reviewCount: 0,
          distribution: {} as Record<string, number>,
          reviews: [] as DigitalReview[],
        })),
        fetchDigitalProviderPortfolio(sid, { token }).catch(() => [] as DigitalPortfolioProject[]),
      ]);
      setProfile(p);
      setGigs(
        listings.filter(
          (l) => p.isOwner || String(l.status || "published") === "published",
        ),
      );
      setReviews(rev.reviews);
      setDistribution(rev.distribution || {});
      setAvgRating(rev.avgRating || Number(p.avgRating) || 0);
      setReviewCount(rev.reviewCount || Number(p.reviewCount) || 0);
      setProjects(folio);
    } catch (e: any) {
      setError(e?.message || t("services_loadError") || "Could not load profile");
      setProfile(null);
    }
  }, [routeKey, token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const handle = useMemo(() => {
    const u = String(profile?.username || "").replace(/^@/, "");
    return u ? `@${u}` : "";
  }, [profile?.username]);

  const sharePath = useMemo(() => {
    const u = String(profile?.username || "").replace(/^@/, "");
    if (u) return `/services/provider/@${u}`;
    return `/services/provider/${providerId || routeKey}`;
  }, [profile?.username, providerId, routeKey]);

  async function onMessage() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (isOwner || !providerId) return;
    const listingId =
      gigs.find((g) => String(g.status) === "published")?.id || gigs[0]?.id || null;
    setMessaging(true);
    try {
      const convo = await startDigitalServicesConversation(
        { sellerId: providerId, listingId },
        { token },
      );
      router.push(`/chat/${convo.id}` as any);
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || "Could not start chat");
    } finally {
      setMessaging(false);
    }
  }

  async function onPickCover() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (!isOwner || !profile || coverUploadLock.current) return;
    coverUploadLock.current = true;
    setCoverUploading(true);
    try {
      const picked = await presentPhotoSourceMenu({
        multiple: false,
        selectionLimit: 1,
        allowsEditing: true,
        aspect: [16, 9],
        copy: {
          title: t("services_coverPhotoOnly") || "Cover photo",
          gallery: t("nativePhoto_gallery") || "Choose from Photos",
          camera: t("nativePhoto_camera") || "Take Photo",
          cancel: t("nativePhoto_cancel") || "Cancel",
          permPhotos: t("nativePhoto_permPhotos") || "Allow photo access to continue.",
          permCamera: t("nativePhoto_permCamera") || "Camera access is required.",
        },
      });
      if (!picked[0]) return;
      const uploaded = await uploadPickedPhoto(picked[0], { token });
      // A cover-only endpoint cannot erase a concurrent profile edit.
      // An older backend rejects PATCH instead of silently replacing the profile.
      await updateDigitalProviderCover(uploaded.url, { token });
      await load();
    } catch (e: any) {
      Alert.alert(
        t("common_error") || "Error",
        e?.message || t("nativePhoto_uploadFailed") || "Could not update cover",
      );
    } finally {
      coverUploadLock.current = false;
      setCoverUploading(false);
    }
  }

  async function onShare() {
    // Prefer first published gig OG card when available (shows cover image).
    const gigId =
      gigs.find((g) => String(g.status) === "published")?.id || gigs[0]?.id || null;
    const url = gigId
      ? `https://flexamarket.com/api/og/services/digital/${gigId}`
      : `https://flexamarket.com${sharePath}`;
    try {
      await Share.share({
        message: `${profile?.displayName || "Flexa Services"} — ${url}`,
        url,
      });
    } catch {
      Alert.alert(t("services_shareLink") || "Profile link", url);
    }
  }

  function openCreate() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    router.push("/services/digital/sell" as any);
  }

  function ownerErrorMessage(err: any, fallback: string) {
    // Raw API errors: owner + Super Admin only (Sammy). Customers never see them.
    if (user?.isSuperAdmin || isOwner) return err?.message || fallback;
    return t("services_genericError") || "Something went wrong. Please try again.";
  }

  function confirmDeleteGig(gig: DigitalListing) {
    if (!token) return;
    Alert.alert(
      t("common_delete") || "Delete",
      t("services_confirmDeleteGig") || `Delete “${gig.title}”? This hides it from the marketplace.`,
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("common_delete") || "Delete",
          style: "destructive",
          onPress: () => {
            void deleteDigitalListing(gig.id, { token })
              .then(() => load())
              .catch((e: any) =>
                Alert.alert(t("common_error") || "Error", ownerErrorMessage(e, "Delete failed")),
              );
          },
        },
      ],
    );
  }

  function ownerGigMenu(gig: DigitalListing) {
    if (!token) return;
    Alert.alert(gig.title, undefined, [
      {
        text: t("services_viewService") || "Voir le service",
        onPress: () => router.push(`/services/digital/${gig.id}` as any),
      },
      {
        text: t("common_edit") || "Modifier",
        onPress: () => router.push(`/services/digital/sell?id=${gig.id}` as any),
      },
      {
        text:
          String(gig.status) === "published"
            ? t("services_suspendGig") || "Mettre en pause"
            : t("services_publishGigCta") || "Publier",
        onPress: () => {
          void updateDigitalListing(
            gig.id,
            { status: String(gig.status) === "published" ? "paused" : "published" },
            { token },
          )
            .then(() => load())
            .catch((e: any) =>
              Alert.alert(t("common_error") || "Error", ownerErrorMessage(e, "Failed")),
            );
        },
      },
      {
        text: t("common_delete") || "Delete",
        style: "destructive",
        onPress: () => confirmDeleteGig(gig),
      },
      { text: t("common_cancel") || "Annuler", style: "cancel" },
    ]);
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: "services", label: t("services_tabServices") || "Services" },
    { key: "about", label: t("services_tabAbout") || "À propos" },
    { key: "reviews", label: t("services_tabReviews") || "Avis" },
    { key: "portfolio", label: t("services_tabPortfolio") || "Portfolio" },
  ];

  const bottomNavActive =
    isOwner && tab === "services" ? "myservices" : isOwner ? "profile" : undefined;

  return (
    <ServicesShell
      compactHeader
      scroll={false}
      hideTabs
      showBottomNav
      bottomNavActive={bottomNavActive}
      showBack={!isOwner}
    >
      {loading ? (
        <ActivityIndicator color={C.green} style={{ marginTop: 40 }} />
      ) : error || !profile ? (
        <View style={styles.empty}>
          <Text style={styles.err}>{error || "Not found"}</Text>
          <Pressable style={styles.retry} onPress={() => void load()}>
            <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load().finally(() => setRefreshing(false));
              }}
              tintColor={C.green}
            />
          }
          contentContainerStyle={{ paddingBottom: 28 }}
          testID="provider-profile-screen"
        >
          <View>
            <Pressable onPress={() => profile.coverPhotoUrl && setCoverPreview(true)}>
              {profile.coverPhotoUrl ? (
                <Image
                  source={{ uri: profile.coverPhotoUrl }}
                  style={{ width, height: coverH }}
                  contentFit="cover"
                  contentPosition={{
                    left: "50%",
                    top: `${Math.round((profile.coverPosition ?? 0.5) * 100)}%`,
                  }}
                />
              ) : (
                <View style={{ width, height: coverH, backgroundColor: C.greenSoft }} />
              )}
            </Pressable>
            {isOwner ? (
              <Pressable
                hitSlop={6}
                style={styles.coverCam}
                onPress={() => void onPickCover()}
                onLongPress={() => router.push("/services/provider/edit" as any)}
                disabled={coverUploading}
                testID="provider-cover-edit"
                accessibilityLabel={t("services_coverPhotoOnly") || "Cover photo"}
              >
                {coverUploading ? (
                  <ActivityIndicator color={C.white} size="small" />
                ) : (
                  <Feather name="camera" size={14} color={C.white} />
                )}
              </Pressable>
            ) : null}
          </View>

          <View style={styles.avatarRow}>
            <View style={styles.avatarWrap}>
              {profile.avatarUrl ? (
                <Image source={{ uri: profile.avatarUrl }} style={styles.avatar} contentFit="cover" />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.initials}>
                    {(profile.displayName || "?").slice(0, 2).toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
            {!isOwner ? (
              <View style={styles.actionBtns}>
                <Pressable
                  hitSlop={2}
                  style={[styles.iconBtn, favorited && styles.iconBtnOn]}
                  onPress={() => providerId > 0 && toggleProviderFavorite(providerId)}
                  testID="provider-favorite"
                >
                  <Feather name="heart" size={20} color={favorited ? C.white : C.green} />
                </Pressable>
                <Pressable hitSlop={2} style={styles.iconBtn} onPress={() => void onShare()} testID="provider-share">
                  <Feather name="share" size={20} color={C.green} />
                </Pressable>
              </View>
            ) : null}
          </View>

          <View style={styles.identity}>
            <View style={styles.nameRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name}>{profile.displayName}</Text>
                {handle ? <Text style={styles.handle}>{handle}</Text> : null}
              </View>
              {isOwner ? (
                <Pressable
                  style={styles.editPill}
                  onPress={() => router.push("/services/provider/edit" as any)}
                  testID="provider-edit-cta"
                >
                  <Feather name="edit-2" size={14} color={C.green} />
                  <Text style={styles.editPillText}>
                    {t("services_editProfile") || "Modifier le profil"}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{levelLabel(profile.sellerLevel, t)}</Text>
                </View>
              )}
            </View>
            {profile.bio || profile.headline ? (
              <Text style={styles.bio}>{profile.bio || profile.headline}</Text>
            ) : null}
          </View>

          {!isOwner ? (
            <View style={styles.ctaWrap}>
              <Pressable
                style={styles.cta}
                onPress={() => void onMessage()}
                disabled={messaging}
                testID="provider-message-cta"
              >
                {messaging ? (
                  <ActivityIndicator color={C.white} />
                ) : (
                  <>
                    <Feather name="message-circle" size={18} color={C.white} />
                    <Text style={styles.ctaText}>
                      {t("services_sendMessage") || "Envoyer un message"}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          ) : null}

          <View style={styles.tabs}>
            {tabs.map((item) => {
              const on = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={[styles.tab, on && styles.tabOn]}
                  onPress={() => setTab(item.key)}
                  testID={`provider-tab-${item.key}`}
                >
                  <Text style={[styles.tabText, on && styles.tabTextOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.tabBody}>
            {tab === "services" ? (
              <View>
                {isOwner ? (
                  <View style={styles.mesServicesRow}>
                    <Text style={styles.mesServicesTitle}>
                      {t("services_myServicesHeading") || "Mes services"}
                    </Text>
                    {canCreateService ? (
                      <Pressable
                        style={styles.createPill}
                        onPress={openCreate}
                        testID="provider-create-service"
                        hitSlop={8}
                      >
                        <Text style={styles.createPillText}>
                          {t("services_createShort") || "+ Créer"}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {gigs.length === 0 ? (
                  <Text style={styles.emptyText}>
                    {t("services_noDigitalListings") || "No services published yet."}
                  </Text>
                ) : (
                  <View style={styles.serviceGrid}>
                    {gigs.map((g) => (
                      <View
                        key={g.id}
                        style={[styles.serviceCard, { width: serviceCardWidth }]}
                        testID={`provider-service-${g.id}`}
                      >
                        <DigitalMarketplaceCard
                          id={g.id}
                          width={serviceCardWidth}
                          title={g.title}
                          imageUrl={g.coverImage}
                          formattedPrice={formatDigitalStartingPrice(g)}
                          rating={g.avgRating}
                          reviewCount={g.reviewCount}
                          providerName={profile.displayName}
                          providerAvatarUrl={profile.avatarUrl}
                          onOpen={() => router.push(`/services/digital/${g.id}` as any)}
                        />
                        <Text style={styles.servicePriceLine} numberOfLines={1}>
                          {t("services_startingFromShort") || "À partir de"} {formatDigitalStartingPrice(g)}
                        </Text>
                        {isOwner ? (
                          <View style={styles.serviceOwnerRow}>
                            <Pressable
                              style={styles.serviceEdit}
                              onPress={() => router.push(`/services/digital/sell?id=${g.id}` as any)}
                              testID={`provider-service-edit-${g.id}`}
                            >
                              <Feather name="edit-2" size={12} color={C.green} />
                              <Text style={styles.serviceEditText} numberOfLines={1}>
                                {t("services_editShort") || "Modifier"}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={styles.serviceDelete}
                              onPress={() => confirmDeleteGig(g)}
                              testID={`provider-service-delete-${g.id}`}
                            >
                              <Feather name="trash-2" size={12} color="#b91c1c" />
                              <Text style={styles.serviceDeleteText} numberOfLines={1}>
                                {t("common_delete") || "Supprimer"}
                              </Text>
                            </Pressable>
                          </View>
                        ) : null}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ) : null}

            {tab === "about" ? (
              <View style={styles.aboutBlock}>
                {profile.bio ? (
                  <Text style={styles.aboutText}>{profile.bio}</Text>
                ) : (
                  <Text style={styles.emptyText}>
                    {t("services_noAboutYet") || "Aucune information pour le moment."}
                  </Text>
                )}
                {profile.professionalCategory ? (
                  <>
                    <Text style={styles.aboutLabel}>
                      {t("services_professionalCategory") || "Catégorie professionnelle"}
                    </Text>
                    <Text style={styles.aboutText}>{profile.professionalCategory}</Text>
                  </>
                ) : null}
                {profile.skills && profile.skills.length > 0 ? (
                  <>
                    <Text style={styles.aboutLabel}>{t("services_skills") || "Compétences"}</Text>
                    <Text style={styles.aboutText}>{profile.skills.join(" · ")}</Text>
                  </>
                ) : null}
                {profile.experienceText ? (
                  <>
                    <Text style={styles.aboutLabel}>{t("services_experience") || "Expérience"}</Text>
                    <Text style={styles.aboutText}>{profile.experienceText}</Text>
                  </>
                ) : null}
                {profile.locationPublic || profile.country ? (
                  <>
                    <Text style={styles.aboutLabel}>
                      {t("services_locationPublic") || "Localisation"}
                    </Text>
                    <Text style={styles.aboutText}>
                      {profile.locationPublic || profile.country}
                    </Text>
                  </>
                ) : null}
                {profile.languages && profile.languages.length > 0 ? (
                  <>
                    <Text style={styles.aboutLabel}>{t("services_languages") || "Langues"}</Text>
                    <Text style={styles.aboutText}>{profile.languages.join(" · ")}</Text>
                  </>
                ) : null}
                {profile.availability ? (
                  <>
                    <Text style={styles.aboutLabel}>
                      {t("services_availability") || "Disponibilité"}
                    </Text>
                    <Text style={styles.aboutText}>{profile.availability}</Text>
                  </>
                ) : null}
                {profile.memberSince ? (
                  <>
                    <Text style={styles.aboutLabel}>
                      {t("services_memberSince") || "Membre depuis"}
                    </Text>
                    <Text style={styles.aboutText}>
                      {new Date(profile.memberSince).toLocaleDateString()}
                    </Text>
                  </>
                ) : null}
              </View>
            ) : null}

            {tab === "reviews" ? (
              reviewCount === 0 ? (
                <Text style={styles.emptyText}>
                  {t("services_noReviewsYet") || "Aucun avis pour le moment."}
                </Text>
              ) : (
                <View>
                  <Text style={styles.ratingSummary}>
                    ★ {avgRating.toFixed(1)} · {reviewCount} {t("services_tabReviews") || "avis"}
                  </Text>
                  <View style={styles.distRow}>
                    {[5, 4, 3, 2, 1].map((star) => {
                      const count = Number(distribution[String(star)] || 0);
                      const pct = reviewCount > 0 ? Math.round((count / reviewCount) * 100) : 0;
                      return (
                        <View key={star} style={styles.distItem}>
                          <Text style={styles.distLabel}>{star}★</Text>
                          <View style={styles.distTrack}>
                            <View style={[styles.distFill, { width: `${pct}%` }]} />
                          </View>
                          <Text style={styles.distCount}>{count}</Text>
                        </View>
                      );
                    })}
                  </View>
                  {reviews.map((r) => (
                    <View key={r.id} style={styles.reviewCard} testID={`provider-review-${r.id}`}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                        <Text style={[styles.reviewMeta, { flex: 1 }]}>
                          ★ {Number(r.rating).toFixed(1)} · {r.reviewerName || "—"}
                          {r.createdAt ? ` · ${new Date(r.createdAt).toLocaleDateString()}` : ""}
                        </Text>
                        {token ? (
                          <Pressable
                            testID={`provider-review-report-${r.id}`}
                            hitSlop={8}
                            onPress={() =>
                              Alert.alert(
                                t("services_reportReview") || "Report review",
                                t("services_reportReviewBody") || "Report this review as inappropriate?",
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
                                          reason: "Inappropriate provider review",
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
                            <Feather name="flag" size={14} color={C.muted} />
                          </Pressable>
                        ) : null}
                      </View>
                      {r.listingTitle ? (
                        <Text style={styles.reviewListing}>{r.listingTitle}</Text>
                      ) : null}
                      {r.comment ? <Text style={styles.reviewBody}>{r.comment}</Text> : null}
                    </View>
                  ))}
                </View>
              )
            ) : null}

            {tab === "portfolio" ? (
              <View style={{ gap: 14 }}>
                {isOwner ? (
                  <Pressable
                    style={styles.addPortfolio}
                    onPress={() => router.push("/services/provider/portfolio" as any)}
                    testID="provider-manage-portfolio"
                  >
                    <Feather name="plus" size={16} color={C.green} />
                    <Text style={styles.addPortfolioText}>
                      {t("services_managePortfolio") || "Gérer mon portfolio"}
                    </Text>
                  </Pressable>
                ) : null}
                {projects.length === 0 ? (
                  <Text style={styles.emptyText}>
                    {t("services_noPortfolio") || "Aucun portfolio pour le moment."}
                  </Text>
                ) : (
                  projects.map((p) => (
                    <View key={p.id} style={styles.projectCard}>
                      {p.images[0] ? (
                        <Pressable onPress={() => setLightboxUri(p.images[0])}>
                          <Image
                            source={{ uri: p.images[0] }}
                            style={styles.projectCover}
                            contentFit="cover"
                          />
                        </Pressable>
                      ) : null}
                      {p.title ? <Text style={styles.projectTitle}>{p.title}</Text> : null}
                      {p.description ? (
                        <Text style={styles.projectDesc}>{p.description}</Text>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </View>
          {profile && !isOwner ? <DigitalSafetyActions sellerId={providerId} /> : null}
        </ScrollView>
      )}

      {coverPreview && profile?.coverPhotoUrl ? (
        <Pressable style={styles.lightbox} onPress={() => setCoverPreview(false)}>
          <Image
            source={{ uri: profile.coverPhotoUrl }}
            style={styles.lightboxImg}
            contentFit="contain"
          />
        </Pressable>
      ) : null}
      {lightboxUri ? (
        <Pressable style={styles.lightbox} onPress={() => setLightboxUri(null)}>
          <Image source={{ uri: lightboxUri }} style={styles.lightboxImg} contentFit="contain" />
        </Pressable>
      ) : null}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  coverCam: {
    position: "absolute",
    right: 12,
    bottom: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(0,88,59,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginTop: -48,
  },
  avatarWrap: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 4,
    borderColor: C.white,
    backgroundColor: C.white,
    overflow: "hidden",
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  avatar: { width: "100%", height: "100%" },
  avatarFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#F5C542" },
  initials: { fontSize: 28, fontWeight: "900", color: C.white },
  actionBtns: { flexDirection: "row", gap: 10, marginBottom: 8 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: C.green,
    backgroundColor: C.white,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnOn: { backgroundColor: C.green, borderColor: C.green },
  identity: { paddingHorizontal: 16, marginTop: 12, gap: 6 },
  nameRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  name: { fontSize: 26, fontWeight: "900", color: C.ink },
  handle: { fontSize: 15, color: C.muted, fontWeight: "600", marginTop: 2 },
  badge: {
    backgroundColor: C.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 4,
  },
  badgeText: { color: C.green, fontSize: 12, fontWeight: "800" },
  editPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1.5,
    borderColor: C.green,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: C.white,
  },
  editPillText: { color: C.green, fontSize: 13, fontWeight: "800" },
  bio: { fontSize: 16, color: C.ink, lineHeight: 22, marginTop: 4 },
  ctaWrap: { paddingHorizontal: 16, marginTop: 16 },
  cta: {
    height: 52,
    borderRadius: 12,
    backgroundColor: C.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaText: { color: C.white, fontSize: 16, fontWeight: "800" },
  tabs: {
    flexDirection: "row",
    marginTop: 18,
    paddingHorizontal: 16,
    gap: 8,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.border,
  },
  tabOn: { backgroundColor: C.green, borderColor: C.green },
  tabText: { fontSize: 13, fontWeight: "700", color: C.ink },
  tabTextOn: { color: C.white },
  tabBody: { paddingHorizontal: 16, paddingTop: 16 },
  serviceGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  serviceCard: {
    backgroundColor: C.white,
    borderRadius: 14,
    paddingBottom: 8,
  },
  servicePriceLine: {
    marginTop: 6,
    paddingHorizontal: 2,
    fontSize: 12,
    fontWeight: "800",
    color: C.green,
  },
  serviceOwnerRow: { marginTop: 6, flexDirection: "row", gap: 6 },
  serviceEdit: {
    flex: 1,
    minHeight: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 6,
  },
  serviceEditText: { color: C.green, fontWeight: "800", fontSize: 11 },
  serviceDelete: {
    flex: 1,
    minHeight: 30,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#FECACA",
    backgroundColor: "#FEF2F2",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 6,
  },
  serviceDeleteText: { color: "#b91c1c", fontWeight: "800", fontSize: 11 },
  mesServicesRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  mesServicesTitle: { fontSize: 20, fontWeight: "800", color: C.ink },
  createPill: {
    backgroundColor: C.green,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: "center",
  },
  createPillText: { color: C.white, fontWeight: "800", fontSize: 14 },
  aboutBlock: { gap: 8 },
  aboutLabel: { marginTop: 10, fontSize: 13, fontWeight: "800", color: C.muted },
  aboutText: { fontSize: 15, color: C.ink, lineHeight: 22 },
  ratingSummary: { fontSize: 16, fontWeight: "800", color: C.ink, marginBottom: 12 },
  distRow: { gap: 6, marginBottom: 14 },
  distItem: { flexDirection: "row", alignItems: "center", gap: 8 },
  distLabel: { width: 28, fontSize: 12, color: C.muted, fontWeight: "700" },
  distTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.light,
    overflow: "hidden",
  },
  distFill: { height: "100%", backgroundColor: C.green },
  distCount: { width: 24, fontSize: 12, color: C.muted, textAlign: "right" },
  reviewCard: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    gap: 4,
  },
  reviewMeta: { fontSize: 13, fontWeight: "700", color: C.ink },
  reviewListing: { fontSize: 12, color: C.muted },
  reviewBody: { fontSize: 14, color: C.ink, lineHeight: 20 },
  addPortfolio: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: C.green,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  addPortfolioText: { color: C.green, fontWeight: "800", fontSize: 14 },
  projectCard: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: C.white,
    paddingBottom: 12,
    gap: 8,
  },
  projectCover: { width: "100%", height: 170, backgroundColor: C.light },
  projectTitle: { paddingHorizontal: 12, fontSize: 17, fontWeight: "800", color: C.ink },
  projectDesc: { paddingHorizontal: 12, fontSize: 14, color: C.ink, lineHeight: 20 },
  empty: { alignItems: "center", padding: 40, gap: 12 },
  emptyText: { color: C.muted, fontSize: 14, textAlign: "center" },
  err: { color: "#b91c1c", textAlign: "center" },
  retry: {
    backgroundColor: C.green,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: { color: C.white, fontWeight: "800" },
  lightbox: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 50,
  },
  lightboxImg: { width: "100%", height: "80%" },
});
