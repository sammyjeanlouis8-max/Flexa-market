import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGigFavorites } from "@/components/services/GigFavorites";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { createConversation } from "@/lib/chatApi";
import {
  fetchDigitalListings,
  fetchDigitalProviderPortfolio,
  fetchDigitalProviderProfile,
  fetchDigitalProviderReviews,
  formatDigitalStartingPrice,
  type DigitalListing,
  type DigitalPortfolioProject,
  type DigitalProviderProfile,
  type DigitalReview,
} from "@/lib/digitalServicesApi";

const C = {
  green: "#00583B",
  greenSoft: "#E1F5EB",
  ink: "#101020",
  muted: "#545866",
  border: "#DFE5E3",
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

function ProviderServiceCard({
  gig,
  onOpen,
}: {
  gig: DigitalListing;
  onOpen: () => void;
}) {
  const { t } = useLanguage();
  const price = formatDigitalStartingPrice(gig);
  return (
    <Pressable style={styles.serviceCard} onPress={onOpen} testID={`provider-service-${gig.id}`}>
      {gig.coverImage ? (
        <Image source={{ uri: gig.coverImage }} style={styles.serviceCover} contentFit="cover" />
      ) : (
        <View style={[styles.serviceCover, styles.serviceCoverFallback]}>
          <Feather name="image" size={28} color={C.muted} />
        </View>
      )}
      <View style={styles.serviceBody}>
        <Text style={styles.serviceTitle}>{gig.title}</Text>
        <View style={styles.serviceFooter}>
          <Text style={styles.servicePrice}>{price || "—"}</Text>
          <Text style={styles.serviceLink}>
            {t("services_viewService") || "Voir le service"} →
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function DigitalProviderProfileScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ id?: string }>();
  const routeKey = String(params.id || "").trim();
  const { providerFavorites, toggleProviderFavorite } = useGigFavorites();

  const [profile, setProfile] = useState<DigitalProviderProfile | null>(null);
  const [gigs, setGigs] = useState<DigitalListing[]>([]);
  const [projects, setProjects] = useState<DigitalPortfolioProject[]>([]);
  const [reviews, setReviews] = useState<DigitalReview[]>([]);
  const [distribution, setDistribution] = useState<Record<string, number>>({});
  const [avgRating, setAvgRating] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [tab, setTab] = useState<TabKey>("services");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState(false);
  const [lightboxUri, setLightboxUri] = useState<string | null>(null);

  const providerId = Number(profile?.userId) || Number(routeKey) || 0;
  const isOwner = !!(profile?.isOwner || (user?.id && providerId > 0 && Number(user.id) === providerId));
  const favorited = providerId > 0 ? !!providerFavorites[providerId] : false;
  const coverH = Math.round(width / 2.6);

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
        fetchDigitalListings({ sellerId: sid, limit: 40 }, { token }),
        fetchDigitalProviderReviews(sid, { token }).catch(() => ({
          avgRating: 0,
          reviewCount: 0,
          distribution: {} as Record<string, number>,
          reviews: [] as DigitalReview[],
        })),
        fetchDigitalProviderPortfolio(sid, { token }).catch(() => [] as DigitalPortfolioProject[]),
      ]);
      setProfile(p);
      setGigs(listings.filter((l) => String(l.status || "published") === "published" || p.isOwner));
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
    const listingId = gigs[0]?.id;
    if (!listingId) {
      Alert.alert(
        t("services_noServices") || "No services",
        t("services_providerNoGigChat") || "This provider has no published gig to start a chat.",
      );
      return;
    }
    setMessaging(true);
    try {
      const convo = await createConversation(
        { listingId, sellerId: providerId },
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
    const url = `https://flexamarket.com${sharePath}`;
    try {
      await Share.share({
        message: `${profile?.displayName || "Flexa Services"} — ${url}`,
        url,
      });
    } catch {
      Alert.alert(t("services_shareLink") || "Profile link", url);
    }
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: "services", label: t("services_tabServices") || "Services" },
    { key: "about", label: t("services_tabAbout") || "À propos" },
    { key: "reviews", label: t("services_tabReviews") || "Avis" },
    { key: "portfolio", label: t("services_tabPortfolio") || "Portfolio" },
  ];

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="provider-profile-screen">
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={8}
          testID="provider-profile-back"
        >
          <Feather name="arrow-left" size={20} color={C.white} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {t("services_hubTitle") || "Flexa Services"}
        </Text>
        <Pressable
          style={styles.marketPill}
          onPress={() => router.replace("/" as any)}
          testID="provider-profile-market"
        >
          <Feather name="home" size={12} color={C.white} />
          <Text style={styles.marketPillText}>Flexa Market</Text>
        </Pressable>
      </View>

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
          contentContainerStyle={{ paddingBottom: insets.bottom + 28 }}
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
                style={styles.coverCam}
                onPress={() => router.push("/services/provider/edit" as any)}
                testID="provider-cover-edit"
                hitSlop={6}
              >
                <Feather name="camera" size={14} color={C.white} />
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
                  style={[styles.iconBtn, favorited && styles.iconBtnOn]}
                  onPress={() => providerId > 0 && toggleProviderFavorite(providerId)}
                  testID="provider-favorite"
                >
                  <Feather name="heart" size={20} color={favorited ? C.white : C.green} />
                </Pressable>
                <Pressable style={styles.iconBtn} onPress={() => void onShare()} testID="provider-share">
                  <Feather name="share" size={20} color={C.green} />
                </Pressable>
              </View>
            ) : (
              <View style={styles.actionBtns}>
                <Pressable
                  style={styles.iconBtn}
                  onPress={() => router.push("/services/provider/edit" as any)}
                  testID="provider-edit-icon"
                >
                  <Feather name="edit-2" size={18} color={C.green} />
                </Pressable>
                <Pressable style={styles.iconBtn} onPress={() => void onShare()} testID="provider-share">
                  <Feather name="share" size={20} color={C.green} />
                </Pressable>
              </View>
            )}
          </View>

          <View style={styles.identity}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>{profile.displayName}</Text>
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{levelLabel(profile.sellerLevel, t)}</Text>
              </View>
            </View>
            {handle ? <Text style={styles.handle}>{handle}</Text> : null}
            {profile.bio || profile.headline ? (
              <Text style={styles.bio}>{profile.bio || profile.headline}</Text>
            ) : null}
          </View>

          <View style={styles.ctaWrap}>
            {isOwner ? (
              <Pressable
                style={styles.cta}
                onPress={() => router.push("/services/provider/edit" as any)}
                testID="provider-edit-cta"
              >
                <Feather name="edit-3" size={18} color={C.white} />
                <Text style={styles.ctaText}>{t("services_editProfile") || "Modifier le profil"}</Text>
              </Pressable>
            ) : (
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
            )}
          </View>

          <View style={styles.tabs}>
            {tabs.map((item) => {
              const on = tab === item.key;
              return (
                <Pressable
                  key={item.key}
                  style={styles.tab}
                  onPress={() => setTab(item.key)}
                  testID={`provider-tab-${item.key}`}
                >
                  <Text style={[styles.tabText, on && styles.tabTextOn]}>{item.label}</Text>
                  {on ? <View style={styles.tabUnderline} /> : null}
                </Pressable>
              );
            })}
          </View>
          <View style={styles.tabRule} />

          <View style={styles.tabBody}>
            {tab === "services" ? (
              gigs.length === 0 ? (
                <Text style={styles.emptyText}>
                  {t("services_noDigitalListings") || "No services published yet."}
                </Text>
              ) : (
                gigs.map((g) => (
                  <ProviderServiceCard
                    key={g.id}
                    gig={g}
                    onOpen={() => router.push(`/services/digital/${g.id}` as any)}
                  />
                ))
              )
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
                {profile.displayName ? (
                  <>
                    <Text style={styles.aboutLabel}>
                      {t("services_businessName") || "Nom professionnel"}
                    </Text>
                    <Text style={styles.aboutText}>{profile.displayName}</Text>
                  </>
                ) : null}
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
                    <Text style={styles.aboutLabel}>{t("services_locationPublic") || "Localisation"}</Text>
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
                    <Text style={styles.aboutLabel}>{t("services_availability") || "Disponibilité"}</Text>
                    <Text style={styles.aboutText}>{profile.availability}</Text>
                  </>
                ) : null}
                {profile.memberSince ? (
                  <>
                    <Text style={styles.aboutLabel}>{t("services_memberSince") || "Membre depuis"}</Text>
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
                    ★ {avgRating.toFixed(1)} · {reviewCount}{" "}
                    {t("services_tabReviews") || "avis"}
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
                    <View key={r.id} style={styles.reviewCard}>
                      <Text style={styles.reviewMeta}>
                        ★ {Number(r.rating).toFixed(1)} · {r.reviewerName || "—"}
                        {r.createdAt
                          ? ` · ${new Date(r.createdAt).toLocaleDateString()}`
                          : ""}
                      </Text>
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
                      {p.images.length > 1 ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          <View style={styles.projectThumbs}>
                            {p.images.slice(1).map((uri) => (
                              <Pressable key={uri} onPress={() => setLightboxUri(uri)}>
                                <Image source={{ uri }} style={styles.projectThumb} contentFit="cover" />
                              </Pressable>
                            ))}
                          </View>
                        </ScrollView>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            ) : null}
          </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.white },
  header: {
    backgroundColor: C.green,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { flex: 1, color: C.white, fontSize: 18, fontWeight: "800" },
  marketPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.85)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  marketPillText: { color: C.white, fontSize: 12, fontWeight: "700" },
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
    marginTop: -50,
  },
  avatarWrap: {
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 4,
    borderColor: C.white,
    backgroundColor: C.white,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  avatar: { width: "100%", height: "100%" },
  avatarFallback: { alignItems: "center", justifyContent: "center", backgroundColor: C.greenSoft },
  initials: { fontSize: 28, fontWeight: "900", color: C.green },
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
  iconBtnOn: {
    backgroundColor: C.green,
    borderColor: C.green,
  },
  identity: { paddingHorizontal: 16, marginTop: 12, gap: 6 },
  nameRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  name: { fontSize: 26, fontWeight: "900", color: C.ink },
  badge: {
    backgroundColor: C.greenSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeText: { color: C.green, fontSize: 12, fontWeight: "800" },
  handle: { fontSize: 15, color: C.muted, fontWeight: "600" },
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
    paddingHorizontal: 8,
  },
  tab: { flex: 1, alignItems: "center", paddingVertical: 12 },
  tabText: { fontSize: 14, fontWeight: "600", color: C.ink },
  tabTextOn: { color: C.green, fontWeight: "800" },
  tabUnderline: {
    position: "absolute",
    bottom: 0,
    left: 8,
    right: 8,
    height: 3,
    borderRadius: 2,
    backgroundColor: C.green,
  },
  tabRule: { height: StyleSheet.hairlineWidth, backgroundColor: C.border },
  tabBody: { paddingHorizontal: 16, paddingTop: 16, gap: 16 },
  serviceCard: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: C.white,
    marginBottom: 16,
  },
  serviceCover: { width: "100%", height: 180, backgroundColor: C.light },
  serviceCoverFallback: { alignItems: "center", justifyContent: "center" },
  serviceBody: { padding: 12, gap: 10 },
  serviceTitle: { fontSize: 18, fontWeight: "800", color: C.ink, lineHeight: 24 },
  serviceFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  servicePrice: { fontSize: 20, fontWeight: "900", color: C.ink },
  serviceLink: { fontSize: 14, fontWeight: "700", color: C.green },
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
    alignSelf: "stretch",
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
  projectTitle: {
    paddingHorizontal: 12,
    fontSize: 17,
    fontWeight: "800",
    color: C.ink,
  },
  projectDesc: {
    paddingHorizontal: 12,
    fontSize: 14,
    color: C.ink,
    lineHeight: 20,
  },
  projectThumbs: { flexDirection: "row", gap: 8, paddingHorizontal: 12 },
  projectThumb: { width: 72, height: 72, borderRadius: 10, backgroundColor: C.light },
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
