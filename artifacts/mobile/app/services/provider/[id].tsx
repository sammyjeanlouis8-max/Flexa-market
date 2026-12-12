import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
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
  fetchDigitalProviderProfile,
  fetchDigitalProviderReviews,
  formatDigitalStartingPrice,
  type DigitalListing,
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
  if (l.toLowerCase().includes("top")) return t("services_badgePro") || "Professionnel";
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
  const providerId = Number(params.id);
  const { providerFavorites, toggleProviderFavorite } = useGigFavorites();

  const [profile, setProfile] = useState<DigitalProviderProfile | null>(null);
  const [gigs, setGigs] = useState<DigitalListing[]>([]);
  const [reviews, setReviews] = useState<DigitalReview[]>([]);
  const [avgRating, setAvgRating] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [tab, setTab] = useState<TabKey>("services");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState(false);

  const isOwner = !!(profile?.isOwner || (user?.id && Number(user.id) === providerId));
  const favorited = !!providerFavorites[providerId];
  const coverH = Math.round(width / 2.6);

  const load = useCallback(async () => {
    if (!Number.isFinite(providerId) || providerId < 1) {
      setError("Invalid provider");
      setProfile(null);
      return;
    }
    setError(null);
    try {
      const [p, listings, rev] = await Promise.all([
        fetchDigitalProviderProfile(providerId, { token }),
        fetchDigitalListings({ sellerId: providerId, limit: 40 }, { token }),
        fetchDigitalProviderReviews(providerId, { token }).catch(() => ({
          avgRating: 0,
          reviewCount: 0,
          reviews: [] as DigitalReview[],
        })),
      ]);
      setProfile(p);
      setGigs(listings.filter((l) => String(l.status || "published") === "published" || p.isOwner));
      setReviews(rev.reviews);
      setAvgRating(rev.avgRating || Number(p.avgRating) || 0);
      setReviewCount(rev.reviewCount || Number(p.reviewCount) || 0);
    } catch (e: any) {
      setError(e?.message || t("services_loadError") || "Could not load profile");
      setProfile(null);
    }
  }, [providerId, token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const portfolioItems = useMemo(() => {
    const urls = [...(profile?.portfolioUrls || [])];
    for (const g of gigs) {
      if (g.coverImage) urls.push(g.coverImage);
      for (const img of g.gallery || []) urls.push(img);
    }
    return Array.from(new Set(urls.filter(Boolean)));
  }, [profile, gigs]);

  const handle = useMemo(() => {
    const u = String(profile?.username || "").replace(/^@/, "");
    return u ? `@${u}` : "";
  }, [profile?.username]);

  async function onMessage() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (isOwner) return;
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
    const url = `https://flexamarket.com/services/provider/${providerId}`;
    try {
      await Share.share({
        message: `${profile?.displayName || "Flexa Services"} — ${url}`,
        url,
      });
    } catch {
      try {
        await Linking.openURL(url);
      } catch {
        /* ignore */
      }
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
                  onPress={() => toggleProviderFavorite(providerId)}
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
                {profile.skills && profile.skills.length > 0 ? (
                  <>
                    <Text style={styles.aboutLabel}>{t("services_skills") || "Compétences"}</Text>
                    <Text style={styles.aboutText}>{profile.skills.join(" · ")}</Text>
                  </>
                ) : null}
                {profile.languages && profile.languages.length > 0 ? (
                  <>
                    <Text style={styles.aboutLabel}>{t("services_languages") || "Langues"}</Text>
                    <Text style={styles.aboutText}>{profile.languages.join(" · ")}</Text>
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
                  {reviews.map((r) => (
                    <View key={r.id} style={styles.reviewCard}>
                      <Text style={styles.reviewMeta}>
                        ★ {Number(r.rating).toFixed(1)} · {r.reviewerName || "—"}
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
              portfolioItems.length === 0 ? (
                <Text style={styles.emptyText}>
                  {t("services_noPortfolio") || "Aucun portfolio pour le moment."}
                </Text>
              ) : (
                <View style={styles.portfolioGrid}>
                  {portfolioItems.map((uri) => (
                    <Image
                      key={uri}
                      source={{ uri }}
                      style={styles.portfolioTile}
                      contentFit="cover"
                    />
                  ))}
                </View>
              )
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
  portfolioGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  portfolioTile: {
    width: "48%",
    aspectRatio: 1,
    borderRadius: 12,
    backgroundColor: C.light,
  },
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
