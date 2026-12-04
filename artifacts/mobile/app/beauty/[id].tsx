import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchBeautyBusiness,
  fetchBeautyPortfolio,
  fetchBeautyReviews,
  formatBeautyMoney,
  startBeautyConversation,
  type BeautyBusiness,
  type BeautyPagination,
  type BeautyService,
} from "@/lib/beautyApi";
import { saveBeautyNavContext } from "@/lib/beautyNavContext";
import { beautyTheme as T } from "@/lib/beautyTheme";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PORTFOLIO_PAGE = 24;

function isValidPublicPhone(phone?: string | null): boolean {
  if (!phone) return false;
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 7;
}

export default function BeautyBusinessProfileScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const businessId = Number(id);

  const [row, setRow] = useState<BeautyBusiness | null>(null);
  const [portfolio, setPortfolio] = useState<Array<{ id: number; mediaUrl?: string | null; title?: string | null }>>([]);
  const [portfolioPagination, setPortfolioPagination] = useState<BeautyPagination | null>(null);
  const [portfolioLoadingMore, setPortfolioLoadingMore] = useState(false);
  const [reviews, setReviews] = useState<Array<{ id: number; overallRating: number; comment?: string; ownerReply?: string | null }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"msg" | "call" | null>(null);
  const [galleryUrl, setGalleryUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId)) return;
    setError(null);
    const [biz, folio, revs] = await Promise.all([
      fetchBeautyBusiness(businessId, { token }),
      fetchBeautyPortfolio(businessId, { token, limit: PORTFOLIO_PAGE, offset: 0 }).catch(() => ({
        items: [] as Array<{ id: number; mediaUrl?: string | null; title?: string | null }>,
        pagination: {
          limit: PORTFOLIO_PAGE,
          offset: 0,
          total: 0,
          hasMore: false,
          nextOffset: null,
        },
      })),
      fetchBeautyReviews(businessId, { token }).catch(() => []),
    ]);
    setRow(biz);
    setPortfolio(folio.items.filter((i) => !!i.mediaUrl));
    setPortfolioPagination(folio.pagination);
    setReviews(revs);
  }, [businessId, token]);

  async function loadMorePortfolio() {
    if (!portfolioPagination?.hasMore || portfolioPagination.nextOffset == null) return;
    setPortfolioLoadingMore(true);
    try {
      const next = await fetchBeautyPortfolio(businessId, {
        token,
        limit: PORTFOLIO_PAGE,
        offset: portfolioPagination.nextOffset,
      });
      setPortfolio((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...next.items.filter((item) => !!item.mediaUrl && !seen.has(item.id))];
      });
      setPortfolioPagination(next.pagination);
    } catch {
      /* keep current page */
    } finally {
      setPortfolioLoadingMore(false);
    }
  }

  useEffect(() => {
    setLoading(true);
    void load()
      .catch((e: Error) => setError(e.message || t("beauty_notFound")))
      .finally(() => setLoading(false));
  }, [load, t]);

  const canCall = isValidPublicPhone(row?.phone);
  const isOwner = !!(user?.id && row?.ownerId && Number(user.id) === Number(row.ownerId));

  const hoursLabel = useMemo(() => {
    if (!row?.hours?.length) return null;
    return row.hours
      .slice()
      .sort((a, b) => a.weekday - b.weekday)
      .map((h) => {
        const day = WEEKDAYS[h.weekday] || String(h.weekday);
        if (h.isClosed) return `${day}: ${t("beauty_closed")}`;
        return `${day}: ${h.openTime}–${h.closeTime}`;
      });
  }, [row?.hours, t]);

  function bookService(service: BeautyService) {
    router.push({
      pathname: "/beauty/book",
      params: {
        businessId: String(businessId),
        serviceId: String(service.id),
      },
    } as any);
  }

  async function onCall() {
    if (!row?.phone || !canCall) return;
    setBusy("call");
    try {
      const tel = `tel:${row.phone.replace(/[^\d+]/g, "")}`;
      const supported = await Linking.canOpenURL(tel);
      if (!supported) {
        setError(t("beauty_callUnavailable") || "Calling is not available on this device.");
        return;
      }
      await Linking.openURL(tel);
    } catch {
      setError(t("beauty_callUnavailable") || "Could not open dialer.");
    } finally {
      setBusy(null);
    }
  }

  async function onMessage(serviceId?: number) {
    if (!token) {
      router.push("/login" as any);
      return;
    }
    if (isOwner) {
      setError(t("beauty_cannotMessageSelf") || "You cannot message your own business.");
      return;
    }
    setBusy("msg");
    setError(null);
    try {
      await saveBeautyNavContext(
        { path: `/beauty/${businessId}`, businessId, serviceId },
        { markChatReturn: true },
      );
      const conv = await startBeautyConversation(
        { businessId, serviceId },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      setError(e?.message || t("beauty_messageFailed") || "Could not start conversation.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <BeautyShell
      title={row?.name || t("beauty_hubTitle")}
      subtitle={row ? `${row.city}, ${row.country}` : undefined}
      scroll={false}
    >
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load()
                .catch((e: Error) => setError(e.message))
                .finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error && !row ? (
          <Text style={styles.err}>{error}</Text>
        ) : !row ? (
          <Text style={styles.muted}>{t("beauty_notFound")}</Text>
        ) : (
          <>
            <View style={styles.hero}>
              {(row.coverUrl || row.logoUrl) ? (
                <Image source={{ uri: (row.coverUrl || row.logoUrl) as string }} style={styles.heroImg} />
              ) : (
                <View style={[styles.heroImg, styles.heroPlaceholder]} />
              )}
              {row.logoUrl ? (
                <View style={styles.logoWrap}>
                  <Image source={{ uri: row.logoUrl }} style={styles.logo} />
                </View>
              ) : null}
            </View>

            <View style={styles.nameRow}>
              <Text style={styles.name}>{row.name}</Text>
              {row.identityVerifiedBadge || row.identityStatus === "verified" ? (
                <View style={styles.verified}>
                  <Text style={styles.verifiedText}>{t("beauty_verified")}</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.meta}>
              {(row.avgRating ?? 0) > 0 ? `★ ${(row.avgRating ?? 0).toFixed(1)} (${row.ratingCount ?? 0}) · ` : ""}
              {row.openNow ? t("beauty_openNow") : t("beauty_closed")}
              {row.homeServiceAvailable ? ` · ${t("beauty_homeService") || "Home service"}` : ""}
            </Text>
            {row.publicAddress || row.city ? (
              <Text style={styles.meta}>
                {[row.publicAddress, row.city, row.region, row.country].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
            {row.description ? <Text style={styles.desc}>{row.description}</Text> : null}

            <View style={styles.actions}>
              {canCall ? (
                <Pressable
                  style={[styles.actionBtn, styles.actionSecondary]}
                  disabled={busy === "call"}
                  onPress={() => void onCall()}
                >
                  <Text style={styles.actionSecondaryText}>{t("beauty_call") || "Call"}</Text>
                </Pressable>
              ) : null}
              {!isOwner ? (
                <Pressable
                  style={[styles.actionBtn, styles.actionSecondary]}
                  disabled={busy === "msg"}
                  onPress={() => void onMessage()}
                >
                  {busy === "msg" ? (
                    <ActivityIndicator color={T.accent} />
                  ) : (
                    <Text style={styles.actionSecondaryText}>{t("beauty_message") || "Message"}</Text>
                  )}
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.actionBtn, styles.actionPrimary]}
                onPress={() => {
                  const first = row.services?.[0];
                  if (first) bookService(first);
                  else router.push({ pathname: "/beauty/book", params: { businessId: String(businessId) } } as any);
                }}
              >
                <Text style={styles.actionPrimaryText}>{t("beauty_bookAppointment") || "Book Appointment"}</Text>
              </Pressable>
            </View>

            {error ? <Text style={styles.err}>{error}</Text> : null}

            {hoursLabel ? (
              <>
                <Text style={styles.section}>{t("beauty_hours") || "Hours"}</Text>
                {hoursLabel.map((line) => (
                  <Text key={line} style={styles.hoursLine}>{line}</Text>
                ))}
              </>
            ) : null}

            <Text style={styles.section}>{t("beauty_services")}</Text>
            {(row.services || []).length === 0 ? (
              <Text style={styles.muted}>{t("beauty_noServices")}</Text>
            ) : (
              (row.services || []).map((svc) => (
                <View key={svc.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      {svc.imageUrl ? (
                        <Image source={{ uri: svc.imageUrl }} style={styles.svcImage} />
                      ) : null}
                      <Text style={styles.svcName}>{svc.name}</Text>
                      <Text style={styles.muted}>
                        {formatBeautyMoney(svc.price, svc.currency)} · {svc.durationMinutes} min
                      </Text>
                      {svc.description ? (
                        <Text style={styles.svcDesc} numberOfLines={2}>{svc.description}</Text>
                      ) : null}
                    </View>
                    <View style={styles.svcActions}>
                      {!isOwner ? (
                        <Pressable style={styles.msgBtn} onPress={() => void onMessage(svc.id)}>
                          <Text style={styles.msgBtnText}>{t("beauty_message") || "Message"}</Text>
                        </Pressable>
                      ) : null}
                      <Pressable style={styles.bookBtn} onPress={() => bookService(svc)}>
                        <Text style={styles.bookBtnText}>{t("beauty_book")}</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              ))
            )}

            {(row.professionals || []).length > 0 ? (
              <>
                <Text style={styles.section}>{t("beauty_staff")}</Text>
                {(row.professionals || []).map((pro) => (
                  <View key={pro.id} style={styles.card}>
                    <View style={styles.proRow}>
                      {pro.photoUrl ? (
                        <Image source={{ uri: pro.photoUrl }} style={styles.proPhoto} />
                      ) : (
                        <View style={[styles.proPhoto, styles.heroPlaceholder]} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.svcName}>{pro.fullName}</Text>
                        <Text style={styles.muted}>
                          {[pro.role, pro.yearsExperience ? `${pro.yearsExperience} yrs` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </>
            ) : null}

            {portfolio.length > 0 ? (
              <>
                <Text style={styles.section}>{t("beauty_portfolio") || "Portfolio"}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {portfolio.map((item) => (
                    <Pressable key={item.id} onPress={() => setGalleryUrl(item.mediaUrl || null)}>
                      <Image source={{ uri: item.mediaUrl as string }} style={styles.portfolioImg} />
                    </Pressable>
                  ))}
                </ScrollView>
                {portfolioPagination?.hasMore ? (
                  <Pressable
                    style={[styles.msgBtn, { marginTop: 10, alignSelf: "flex-start" }]}
                    disabled={portfolioLoadingMore}
                    onPress={() => void loadMorePortfolio()}
                  >
                    {portfolioLoadingMore ? (
                      <ActivityIndicator color={T.accent} />
                    ) : (
                      <Text style={styles.msgBtnText}>{t("beauty_loadMore") || "Load more"}</Text>
                    )}
                  </Pressable>
                ) : null}
              </>
            ) : null}

            {reviews.length > 0 ? (
              <>
                <Text style={styles.section}>{t("beauty_reviews") || "Reviews"}</Text>
                {reviews.map((rev) => (
                  <View key={rev.id} style={styles.card}>
                    <Text style={styles.svcName}>★ {rev.overallRating.toFixed(1)}</Text>
                    {rev.comment ? <Text style={styles.svcDesc}>{rev.comment}</Text> : null}
                    {rev.ownerReply ? (
                      <Text style={[styles.muted, { marginTop: 6 }]}>
                        {t("beauty_ownerReply") || "Owner"}: {rev.ownerReply}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      <Modal visible={!!galleryUrl} transparent animationType="fade" onRequestClose={() => setGalleryUrl(null)}>
        <Pressable style={styles.galleryBackdrop} onPress={() => setGalleryUrl(null)}>
          {galleryUrl ? <Image source={{ uri: galleryUrl }} style={styles.galleryImg} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 16,
    overflow: "hidden",
    marginBottom: 20,
    height: 180,
    backgroundColor: "rgba(139,69,87,0.08)",
  },
  heroImg: { width: "100%", height: "100%" },
  heroPlaceholder: { backgroundColor: "rgba(139,69,87,0.12)" },
  logoWrap: {
    position: "absolute",
    left: 14,
    bottom: -18,
    width: 64,
    height: 64,
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: T.white,
    backgroundColor: T.white,
  },
  logo: { width: "100%", height: "100%" },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  name: { fontSize: 22, fontWeight: "900", color: T.ink, flexShrink: 1 },
  verified: {
    backgroundColor: "#e0f2fe",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  verifiedText: { color: "#0369a1", fontWeight: "800", fontSize: 11 },
  meta: { color: T.muted, fontSize: 13, marginTop: 4 },
  desc: { color: T.ink, fontSize: 14, lineHeight: 20, marginTop: 10 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  actionBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 42,
    justifyContent: "center",
    alignItems: "center",
  },
  actionPrimary: { backgroundColor: T.accent, flexGrow: 1 },
  actionSecondary: {
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  actionPrimaryText: { color: T.white, fontWeight: "800", fontSize: 13 },
  actionSecondaryText: { color: T.ink, fontWeight: "800", fontSize: 13 },
  section: { marginTop: 20, marginBottom: 8, fontSize: 16, fontWeight: "800", color: T.ink },
  hoursLine: { color: T.muted, fontSize: 12, marginBottom: 2 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rowBetween: { flexDirection: "row", alignItems: "center" },
  svcImage: { width: "100%", height: 110, borderRadius: 10, marginBottom: 8 },
  svcName: { fontWeight: "800", color: T.ink, fontSize: 15 },
  svcDesc: { color: T.muted, fontSize: 12, marginTop: 4 },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  svcActions: { gap: 6 },
  bookBtn: {
    backgroundColor: T.accent,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 40,
    justifyContent: "center",
  },
  bookBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  msgBtn: {
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    minHeight: 38,
    justifyContent: "center",
  },
  msgBtnText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  proRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  proPhoto: { width: 48, height: 48, borderRadius: 24 },
  portfolioImg: {
    width: 140,
    height: 140,
    borderRadius: 14,
    marginRight: 10,
    backgroundColor: "rgba(139,69,87,0.08)",
  },
  galleryBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  galleryImg: { width: "100%", height: "80%" },
  err: { color: "#b91c1c", marginTop: 12 },
});
