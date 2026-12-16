import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  deleteDigitalListing,
  fetchDigitalListing,
  formatDigitalPackagePrice,
  startDigitalServicesConversation,
  updateDigitalListing,
  type DigitalListing,
  type DigitalPackage,
  type DigitalReview,
} from "@/lib/digitalServicesApi";
import { reportContent } from "@/lib/engagementApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const TIER_ORDER = ["basic", "standard", "premium"];

export default function DigitalServiceDetailScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Number(params.id);

  const [listing, setListing] = useState<DigitalListing | null>(null);
  const [packages, setPackages] = useState<DigitalPackage[]>([]);
  const [reviews, setReviews] = useState<DigitalReview[]>([]);
  const [selectedPkgId, setSelectedPkgId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [requirements, setRequirements] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!Number.isFinite(id) || id < 1) {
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
        const mid = sorted.find((p) => p.tier === "standard") || sorted[0];
        return mid?.id ?? null;
      });
    } catch (e: any) {
      // Detailed errors only for Super Admin (Sammy) or while debugging own listing load.
      const detail = e?.message || "Not found";
      setError(user?.isSuperAdmin ? detail : t("services_listingUnavailable") || "This service is unavailable.");
      setListing(null);
      setPackages([]);
      setReviews([]);
    }
  }, [id, token, user?.isSuperAdmin, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const selected = useMemo(
    () => packages.find((p) => p.id === selectedPkgId) || null,
    [packages, selectedPkgId],
  );

  const isOwner =
    !!token &&
    !!listing &&
    user?.id != null &&
    Number(listing.sellerId) === Number(user.id);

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
              .then(() => router.replace("/services/provider/" + String(user?.id || "") as any))
              .catch((e: any) =>
                Alert.alert(t("common_error") || "Error", ownerErrorMessage(e, "Delete failed")),
              );
          },
        },
      ],
    );
  }

  function onOrderBlocked() {
    // Apple 3.1.1 — digital gigs must not create paid/offline-settlement orders in the store binary.
    Alert.alert(
      t("services_orderUnavailable") || "Ordering unavailable",
      t("services_orderUnavailableBody") ||
        "Paid digital orders are not available in the App Store / Play app yet. Message the seller to discuss the gig.",
    );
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

  const features = Array.isArray(selected?.features) ? selected!.features! : [];

  return (
    <ServicesShell title={t("services_digitalServices") || "Digital Services"} scroll={false}>
      <View style={{ flex: 1 }} testID="digital-service-detail">
        <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
          <Pressable
            testID="auto-id-47deb448"
            onPress={() => router.push("/services/digital" as any)}
            style={{ marginBottom: 12 }}
          >
            <Text style={styles.back}>← {t("services_digitalServices") || "Digital Services"}</Text>
          </Pressable>

          {loading ? (
            <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
          ) : error || !listing ? (
            <Text style={styles.error}>{error || "Not found"}</Text>
          ) : (
            <>
              {listing.coverImage ? (
                <Image source={{ uri: listing.coverImage }} style={styles.hero} />
              ) : (
                <View style={[styles.hero, styles.heroFallback]}>
                  <Feather name="zap" size={36} color={T.green} />
                </View>
              )}

              <Pressable
                style={styles.sellerRow}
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
                    <Feather name="user" size={16} color={T.green} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.sellerName}>
                    {listing.sellerName || t("services_digitalServices") || "Seller"}
                  </Text>
                  <Text style={styles.sellerMeta}>
                    {listing.sellerLevel || "New"}
                    {Number(listing.reviewCount) > 0
                      ? ` · ★ ${(Number(listing.avgRating) || 0).toFixed(1)} (${listing.reviewCount})`
                      : ""}
                  </Text>
                </View>
                <View style={styles.levelBadge}>
                  <Text style={styles.levelBadgeText}>{listing.sellerLevel || "New"}</Text>
                </View>
              </Pressable>

              <Text style={styles.title}>{listing.title}</Text>
              <Text style={styles.body}>
                {listing.description ||
                  t("services_noDescription") ||
                  "No description provided."}
              </Text>

              {packages.length > 0 ? (
                <>
                  <Text style={styles.section}>{t("services_packages") || "Packages"}</Text>
                  <View style={styles.tierRow} testID="digital-package-tiers">
                    {packages.map((pkg) => {
                      const active = pkg.id === selectedPkgId;
                      return (
                        <Pressable
                          key={pkg.id}
                          style={[styles.tierChip, active && styles.tierChipOn]}
                          onPress={() => setSelectedPkgId(pkg.id)}
                          testID={`digital-pkg-${pkg.tier}`}
                        >
                          <Text style={[styles.tierPrice, active && styles.tierPriceOn]}>
                            {formatDigitalPackagePrice(pkg)}
                          </Text>
                          <Text style={[styles.tierLabel, active && styles.tierLabelOn]}>
                            {pkg.tier}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {selected ? (
                    <View style={styles.pkgCard}>
                      <Text style={styles.pkgTitle}>{selected.title}</Text>
                      {selected.description ? (
                        <Text style={styles.muted}>{selected.description}</Text>
                      ) : null}
                      <View style={styles.metaRow}>
                        <Text style={styles.meta}>
                          {selected.delivery_days ?? "—"}{" "}
                          {t("services_deliveryDays") || "delivery days"}
                        </Text>
                        <Text style={styles.meta}>
                          {selected.revisions == null || Number(selected.revisions) < 0
                            ? t("services_unlimitedRevisions") || "Unlimited revisions"
                            : `${selected.revisions} ${t("services_revisions") || "revisions"}`}
                        </Text>
                      </View>
                      {features.length > 0 ? (
                        <View style={{ marginTop: 10, gap: 6 }}>
                          {features.map((f, i) => (
                            <View key={`${f}-${i}`} style={styles.featureRow}>
                              <Feather name="check" size={14} color={T.green} />
                              <Text style={styles.featureText}>{f}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </>
              ) : (
                <>
                  <Text style={styles.section}>{t("services_packages") || "Packages"}</Text>
                  <Text style={styles.muted}>{t("services_noPackagesYet") || "No packages yet."}</Text>
                </>
              )}

              <Text style={styles.section}>{t("services_reviews") || "Reviews"}</Text>
              {reviews.length === 0 ? (
                <Text style={styles.muted} testID="digital-no-reviews">
                  {t("services_noReviews") || "No reviews yet."}
                </Text>
              ) : (
                reviews.slice(0, 8).map((r) => (
                  <View key={r.id} style={styles.reviewCard} testID={`digital-review-${r.id}`}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <Text style={styles.reviewHead}>
                        ★ {r.rating} · {r.reviewerName || t("services_buyer") || "Buyer"}
                      </Text>
                      {token ? (
                        <Pressable
                          testID={`digital-review-report-${r.id}`}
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
                                        reason: "Inappropriate digital service review",
                                      },
                                      token,
                                    )
                                      .then(() =>
                                        Alert.alert(
                                          t("services_reported") || "Reported",
                                          t("services_reportedBody") || "Thanks — moderators will review.",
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

              {!isOwner ? (
                <View style={styles.reqBox} testID="digital-order-requirements">
                  <Text style={styles.section}>
                    {t("services_orderRequirements") || "Order requirements"}
                  </Text>
                  <TextInput
                    style={styles.reqInput}
                    value={requirements}
                    onChangeText={setRequirements}
                    placeholder={
                      t("services_orderRequirementsHint") ||
                      "Describe what you need from the seller…"
                    }
                    placeholderTextColor={T.muted}
                    multiline
                    textAlignVertical="top"
                  />
                </View>
              ) : null}

              <View style={styles.banner}>
                <Text style={styles.bannerText}>
                  {t("services_checkoutDisabledBanner") ||
                    "Checkout is disabled until App Store and Google Play payment requirements are verified."}
                </Text>
              </View>
            </>
          )}
        </ScrollView>

        {!loading && listing ? (
          isOwner ? (
            <View
              style={[styles.orderBar, styles.ownerBar, { paddingBottom: Math.max(12, insets.bottom) }]}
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
            <>
              <View style={[styles.orderBar, { paddingBottom: Math.max(12, insets.bottom) }]}>
                <Pressable
                  style={[styles.orderBtn, { opacity: 0.72 }]}
                  onPress={onOrderBlocked}
                  testID="digital-order-now"
                >
                  <Text style={styles.orderBtnText}>
                    {t("services_orderUnavailable") || "Ordering unavailable"}
                    {selected ? ` · ${formatDigitalPackagePrice(selected)}` : ""}
                  </Text>
                </Pressable>
              </View>
              <Pressable
                style={[styles.chatFab, { bottom: 72 + insets.bottom }, messaging && { opacity: 0.7 }]}
                onPress={() => void onChat()}
                disabled={messaging}
                testID="digital-chat-fab"
              >
                {messaging ? (
                  <ActivityIndicator color={T.white} />
                ) : listing.sellerAvatar ? (
                  <Image source={{ uri: listing.sellerAvatar }} style={styles.chatAvatar} />
                ) : (
                  <Feather name="message-circle" size={22} color={T.white} />
                )}
                <Text style={styles.chatLabel}>{t("services_chatSeller") || "Chat"}</Text>
              </Pressable>
            </>
          )
        ) : null}
      </View>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontSize: 13, fontWeight: "600" },
  error: { color: "#b91c1c", marginTop: 16, fontSize: 13 },
  hero: {
    width: "100%",
    height: 200,
    borderRadius: 16,
    marginBottom: 14,
    backgroundColor: T.blushSoft,
  },
  heroFallback: { alignItems: "center", justifyContent: "center" },
  sellerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: T.blushSoft },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  sellerName: { fontSize: 14, fontWeight: "800", color: T.ink },
  sellerMeta: { fontSize: 12, color: T.muted, marginTop: 2 },
  levelBadge: {
    backgroundColor: "rgba(15, 92, 58, 0.12)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  levelBadgeText: { color: T.green, fontWeight: "800", fontSize: 11 },
  reviewCard: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    marginBottom: 8,
  },
  reviewHead: { fontWeight: "800", color: T.ink, marginBottom: 4, fontSize: 13 },
  title: { fontSize: 22, fontWeight: "900", color: T.ink, letterSpacing: -0.3 },
  body: { marginTop: 12, fontSize: 14, lineHeight: 21, color: T.ink },
  section: { marginTop: 22, marginBottom: 10, fontSize: 14, fontWeight: "800", color: T.ink },
  muted: { color: T.muted, fontSize: 13, lineHeight: 18 },
  tierRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  tierChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
  },
  tierChipOn: {
    borderColor: T.green,
    backgroundColor: "rgba(15, 92, 58, 0.08)",
  },
  tierPrice: { fontSize: 14, fontWeight: "900", color: T.ink },
  tierPriceOn: { color: T.green },
  tierLabel: { marginTop: 4, fontSize: 11, fontWeight: "700", color: T.muted, textTransform: "capitalize" },
  tierLabelOn: { color: T.green },
  pkgCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 14,
    marginBottom: 10,
  },
  pkgTitle: { fontWeight: "800", color: T.ink, fontSize: 15, marginBottom: 6 },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 8 },
  meta: { fontSize: 11, color: T.muted, fontWeight: "600" },
  featureRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  featureText: { flex: 1, fontSize: 13, color: T.ink },
  publishBtn: {
    marginTop: 16,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  publishText: { color: T.white, fontWeight: "800", fontSize: 14 },
  reqBox: { marginTop: 8, marginBottom: 4 },
  reqInput: {
    minHeight: 88,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: T.ink,
  },
  banner: {
    marginTop: 12,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.35)",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
  },
  bannerText: { color: T.ink, fontSize: 12, lineHeight: 17 },
  ownerBar: { flexDirection: "row", gap: 10 },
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
  orderBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: T.blushSoft,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
  },
  orderBtn: {
    backgroundColor: T.accent,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
  },
  orderBtnText: { color: T.white, fontWeight: "900", fontSize: 15 },
  chatFab: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.green,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 14,
    shadowColor: "#0A3D28",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  chatAvatar: { width: 28, height: 28, borderRadius: 14 },
  chatLabel: { color: T.white, fontWeight: "800", fontSize: 13 },
});
