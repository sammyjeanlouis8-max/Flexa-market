/**
 * Séduire Beauty — customer business profile (Pro Max).
 * Matches reference: cover, verified badge, action pills, tabs, category chips, service cards.
 */
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { BeautyShell } from "@/components/beauty/BeautyShell";
import { CustomerHomeIdentityGate } from "@/components/CustomerHomeIdentityGate";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  BARBERSHOP_FILTER_CHIPS,
  barbershopCategoryLabelKey,
} from "@/lib/barbershopCategories";
import {
  addBeautyFavorite,
  fetchBeautyBusiness,
  fetchBeautyFavorites,
  fetchBeautyPortfolio,
  fetchBeautyReviews,
  formatBeautyMoney,
  removeBeautyFavorite,
  startBeautyConversation,
  type BeautyBusiness,
  bookableServices,
  type BeautyService,
} from "@/lib/beautyApi";
import { saveBeautyNavContext } from "@/lib/beautyNavContext";
import {
  isCustomerIdentityRequiredError,
  saveHomeServiceResume,
} from "@/lib/customerHomeServiceAccess";
import { blockUser, reportContent } from "@/lib/engagementApi";

const GREEN = "#087A36";
const DARK_GREEN = "#00552D";
const BURGUNDY = "#8B2945";
const BG = "#F8F8F8";
const BORDER = "#E3E6E4";
const MUTED = "#69716D";
const DARK = "#241C20";
const LIGHT_GREEN = "#E8F7ED";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type TabKey = "services" | "models" | "pros" | "portfolio" | "reviews" | "hours";

function isValidPublicPhone(phone?: string | null): boolean {
  if (!phone) return false;
  return phone.replace(/\D/g, "").length >= 7;
}

export default function BeautyBusinessProfileScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();

  const { id } = useLocalSearchParams<{ id: string }>();
  const businessId = Number(id);

  const [row, setRow] = useState<BeautyBusiness | null>(null);
  const [portfolio, setPortfolio] = useState<Array<{ id: number; mediaUrl?: string | null; title?: string | null }>>([]);
  const [reviews, setReviews] = useState<Array<{ id: number; userId?: number | null; overallRating: number; comment?: string; ownerReply?: string | null }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"msg" | "call" | "fav" | null>(null);
  const [galleryUrl, setGalleryUrl] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>("services");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [favorited, setFavorited] = useState(false);
  const [coverIndex, setCoverIndex] = useState(0);
  /** Selected model/service — Message injects this into the beauty chat card. */
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [showIdvGate, setShowIdvGate] = useState(false);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId)) return;
    setError(null);
    const [biz, items, revs] = await Promise.all([
      fetchBeautyBusiness(businessId, { token }),
      fetchBeautyPortfolio(businessId, { token }).catch(() => []),
      fetchBeautyReviews(businessId, { token }).catch(() => []),
    ]);
    setRow(biz);
    setPortfolio(items.filter((i) => !!i.mediaUrl));
    setReviews(revs);
    if (token) {
      try {
        const favs = await fetchBeautyFavorites({ token });
        setFavorited(favs.some((b) => b.id === businessId));
      } catch {
        /* ignore */
      }
    }
  }, [businessId, token]);

  useFocusEffect(useCallback(() => {
    void load()
      .catch((e: Error) => setError(e.message || t("beauty_notFound")))
      .finally(() => setLoading(false));
  }, [load, t]));

  const canCall = isValidPublicPhone(row?.phone);
  const isOwner = !!(user?.id && row?.ownerId && Number(user.id) === Number(row.ownerId));
  const open = !!row?.openNow && !row?.temporarilyClosed && !row?.vacationMode;
  const verified = !!(row?.identityVerifiedBadge || row?.identityStatus === "verified");

  const coverUrls = useMemo(() => {
    const urls: string[] = [];
    if (row?.coverUrl) urls.push(row.coverUrl);
    for (const p of portfolio) {
      if (p.mediaUrl && !urls.includes(p.mediaUrl)) urls.push(p.mediaUrl);
    }
    if (row?.logoUrl && !urls.length) urls.push(row.logoUrl);
    return urls.slice(0, 6);
  }, [row, portfolio]);

  const hoursLabel = useMemo(() => {
    if (!row?.hours?.length) return [];
    return row.hours
      .slice()
      .sort((a, b) => a.weekday - b.weekday)
      .map((h) => {
        const day = WEEKDAYS[h.weekday] || String(h.weekday);
        if (h.isClosed) return `${day}: ${t("beauty_closed")}`;
        return `${day}: ${h.openTime}–${h.closeTime}`;
      });
  }, [row?.hours, t]);

  const menu = useMemo(() => bookableServices(row), [row]);
  const filteredServices = useMemo(() => {
    let list = menu;
    if (filter !== "all") {
      list = list.filter((s) => {
        const slug = (s as any).categorySlug as string | undefined;
        if (slug) return slug === filter;
        const hay = `${s.name} ${s.description}`.toLowerCase();
        if (filter === "haircuts") return /fade|cut|hair|buzz|crop|taper/i.test(hay);
        if (filter === "beard-shaving") return /beard|shave|mustache|goatee/i.test(hay);
        if (filter === "hair-scalp-care") return /wash|care|scalp|condition|massage/i.test(hay);
        if (filter === "packages-vip") return /package|vip|combo|groom/i.test(hay);
        return true;
      });
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((s) =>
        `${s.name} ${s.description}`.toLowerCase().includes(q),
      );
    }
    return list;
  }, [menu, filter, search]);

  /** Public models = services with a photo (Booksy-style book-from-photo). */
  const models = useMemo(() => menu.filter(s => !!s.imageUrl), [menu]);

  function selectService(service: BeautyService) {
    setSelectedServiceId(service.id);
  }

  function openMenu(add: boolean) {
    if (!isOwner) return;
    router.push({
      pathname: add ? "/beauty/center-add-model" : "/beauty/center-services",
      params: { businessId: String(businessId) },
    } as any);
  }

  function bookService(service: BeautyService) {
    if (isOwner) return openMenu(false);
    if (!token) return router.push("/auth/login" as any);
    setSelectedServiceId(service.id);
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
      if (!(await Linking.canOpenURL(tel))) {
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

  async function onShare() {
    try {
      await Share.share({
        message: `${row?.name || "Séduire Beauty"} — Flexa Market\nhttps://flexamarket.com/api/og/beauty/${businessId}`,
        url: `https://flexamarket.com/api/og/beauty/${businessId}`,
      });
    } catch {
      /* ignore */
    }
  }

  async function toggleFavorite() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    setBusy("fav");
    try {
      if (favorited) {
        await removeBeautyFavorite(businessId, { token });
        setFavorited(false);
      } else {
        await addBeautyFavorite(businessId, { token });
        setFavorited(true);
      }
    } catch (e: unknown) {
      Alert.alert(t("common_error") || "Error", e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  }

  function onReportBusiness() {
    if (!row?.ownerId || isOwner) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    Alert.alert(
      t("beauty_reportTitle") || "Report business",
      t("beauty_reportBody") || "Report this beauty business to Flexa moderation?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("beauty_reportInappropriate") || "Inappropriate",
          onPress: () =>
            void reportContent(
              { targetType: "user", targetId: Number(row.ownerId), reason: "Inappropriate beauty listing" },
              token,
            )
              .then(() =>
                Alert.alert(
                  t("beauty_reportedTitle") || "Reported",
                  t("beauty_reportedBody") || "Thanks — our team will review this business.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("beauty_reportFailed") || "Report failed",
                  e instanceof Error ? e.message : "Try again",
                ),
              ),
        },
      ],
    );
  }

  function onBlockOwner() {
    if (!row?.ownerId || isOwner) return;
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    Alert.alert(
      t("beauty_blockTitle") || "Block business owner",
      t("beauty_blockBody") || "You will no longer see this business or their messages. Continue?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("beauty_block") || "Block",
          style: "destructive",
          onPress: () =>
            void blockUser(Number(row.ownerId), token)
              .then(() =>
                Alert.alert(
                  t("beauty_blockedTitle") || "Blocked",
                  t("beauty_blockedBody") || "Business owner blocked.",
                ),
              )
              .catch((e: unknown) =>
                Alert.alert(
                  t("beauty_blockFailed") || "Block failed",
                  e instanceof Error ? e.message : "Try again",
                ),
              ),
        },
      ],
    );
  }

  async function onMessage(serviceId?: number) {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (isOwner) {
      setError(t("beauty_cannotMessageSelf") || "You cannot message your own business.");
      return;
    }
    const resolvedServiceId =
      serviceId != null && Number.isFinite(serviceId) && serviceId > 0
        ? serviceId
        : selectedServiceId != null && selectedServiceId > 0
          ? selectedServiceId
          : undefined;
    if (resolvedServiceId) setSelectedServiceId(resolvedServiceId);
    setBusy("msg");
    setError(null);
    const service = row?.services?.find((s) => s.id === resolvedServiceId);
    const serviceLocation = service?.serviceLocation || row?.serviceLocationMode || undefined;
    try {
      await saveBeautyNavContext(
        {
          path: `/beauty/${businessId}`,
          businessId,
          serviceId: resolvedServiceId,
        },
        { markChatReturn: true },
      );
      const conv = await startBeautyConversation(
        { businessId, serviceId: resolvedServiceId, serviceLocation },
        { token },
      );
      router.push(`/chat/${conv.id}` as any);
    } catch (e: any) {
      if (isCustomerIdentityRequiredError(e)) {
        saveHomeServiceResume({
          module: "beauty",
          businessId,
          serviceId: resolvedServiceId ?? null,
          serviceLocation: serviceLocation || "at_customer",
          returnPath: `/beauty/${businessId}`,
        });
        setShowIdvGate(true);
        return;
      }
      setError(e?.message || t("beauty_messageFailed") || "Could not start conversation.");
    } finally {
      setBusy(null);
    }
  }

  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const tabs: Array<{ id: TabKey; label: string }> = [
    { id: "services", label: tx("beauty_services", "Services") },
    { id: "models", label: tx("beauty_models", "Models") },
    { id: "pros", label: tx("beauty_professionals", "Professionals") },
    { id: "portfolio", label: tx("beauty_portfolio", "Portfolio") },
    { id: "reviews", label: tx("beauty_reviews", "Reviews") },
    { id: "hours", label: tx("beauty_hours", "Hours") },
  ];

  return (
    <BeautyShell
      title={row?.name || t("beauty_hubTitle")}
      subtitle={row ? `${row.city}, ${row.country}` : undefined}
      scroll={false}
    >
      <CustomerHomeIdentityGate
        visible={showIdvGate}
        onCancel={() => setShowIdvGate(false)}
        onVerify={() => {
          setShowIdvGate(false);
          saveHomeServiceResume({
            module: "beauty",
            businessId,
            serviceId: selectedServiceId,
            serviceLocation: "at_customer",
            returnPath: `/beauty/${businessId}`,
          });
          router.push({ pathname: "/kyc", params: { resume: "home-service" } } as any);
        }}
      />
      <View style={{ flex: 1 }}>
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
              tintColor={GREEN}
            />
          }
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 22 }}
        >
          {loading ? (
            <ActivityIndicator color={GREEN} style={{ marginTop: 24 }} />
          ) : error && !row ? (
            <Text style={styles.err}>{error}</Text>
          ) : !row ? (
            <Text style={styles.muted}>{t("beauty_notFound")}</Text>
          ) : (
            <>
              <View style={styles.hero}>
                {coverUrls[coverIndex] ? (
                  <Image source={{ uri: coverUrls[coverIndex] }} style={styles.heroImg} />
                ) : (
                  <View style={[styles.heroImg, styles.heroPlaceholder]}>
                    <Ionicons name="cut-outline" size={40} color={MUTED} />
                  </View>
                )}
                {coverUrls.length > 1 ? (
                  <View style={styles.coverCounter}>
                    <Text style={styles.coverCounterText}>
                      {coverIndex + 1}/{coverUrls.length}
                    </Text>
                  </View>
                ) : null}
                {coverUrls.length > 1 ? (
                  <View style={styles.coverNav}>
                    <Pressable
                      hitSlop={6}
                      style={styles.coverNavBtn}
                      onPress={() =>
                        setCoverIndex((i) => (i - 1 + coverUrls.length) % coverUrls.length)
                      }
                    >
                      <Ionicons name="chevron-back" size={18} color="#fff" />
                    </Pressable>
                    <Pressable
                      hitSlop={6}
                      style={styles.coverNavBtn}
                      onPress={() => setCoverIndex((i) => (i + 1) % coverUrls.length)}
                    >
                      <Ionicons name="chevron-forward" size={18} color="#fff" />
                    </Pressable>
                  </View>
                ) : null}
              </View>

              <View style={styles.cardPad}>
                <View style={styles.identityRow}>
                  {row.logoUrl ? (
                    <Image source={{ uri: row.logoUrl }} style={styles.logo} />
                  ) : (
                    <View style={[styles.logo, styles.heroPlaceholder]}>
                      <Ionicons name="cut-outline" size={22} color={MUTED} />
                    </View>
                  )}
                  {/* Keep title below cover; logo alone may overlap the banner. */}
                  <View style={styles.identityText} testID="beauty-business-identity">
                    <View style={styles.nameRow}>
                      <Text style={styles.name} numberOfLines={2}>{row.name}</Text>
                      {verified ? (
                        <Ionicons name="checkmark-circle" size={20} color={GREEN} />
                      ) : null}
                    </View>
                    <View style={styles.metaRow}>
                      <View style={[styles.openPill, !open && styles.closedPill]}>
                        <View style={[styles.dot, !open && { backgroundColor: MUTED }]} />
                        <Text style={[styles.openText, !open && { color: MUTED }]}>
                          {open ? tx("beauty_openNow", "Open now") : tx("beauty_closed", "Closed")}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.meta}>
                      {[row.city, row.region, row.country].filter(Boolean).join(", ")}
                    </Text>
                    {(row.avgRating ?? 0) > 0 || (row.ratingCount ?? 0) > 0 ? (
                      <View style={styles.metaRow}>
                        <Ionicons name="star" size={14} color="#F5A623" />
                        <Text style={styles.meta}>
                          {(row.avgRating ?? 0).toFixed(1)} ({row.ratingCount ?? 0} {t("beauty_reviews") || "reviews"})
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View style={styles.actions}>
                  {canCall ? (
                    <Pressable style={styles.actionPill} disabled={busy === "call"} onPress={() => void onCall()}>
                      <Ionicons name="call-outline" size={16} color={DARK} />
                      <Text style={styles.actionText}>{t("beauty_call") || "Call"}</Text>
                    </Pressable>
                  ) : null}
                  {!isOwner ? (
                    <Pressable
                      style={styles.actionPill}
                      disabled={busy === "msg"}
                      onPress={() => void onMessage()}
                      testID="beauty-message-business"
                    >
                      {busy === "msg" ? (
                        <ActivityIndicator color={GREEN} size="small" />
                      ) : (
                        <>
                          <Ionicons name="chatbubble-outline" size={16} color={DARK} />
                          <Text style={styles.actionText}>{t("beauty_message") || "Message"}</Text>
                        </>
                      )}
                    </Pressable>
                  ) : null}
                  <Pressable style={styles.actionPill} disabled={busy === "fav"} onPress={() => void toggleFavorite()}>
                    <Ionicons name={favorited ? "heart" : "heart-outline"} size={16} color={favorited ? BURGUNDY : DARK} />
                    <Text style={styles.actionText}>{t("beauty_favorite") || "Favorite"}</Text>
                  </Pressable>
                  <Pressable style={styles.actionPill} onPress={() => void onShare()}>
                    <Ionicons name="share-outline" size={16} color={DARK} />
                    <Text style={styles.actionText}>{t("beauty_share") || "Share"}</Text>
                  </Pressable>
                  {!isOwner ? (
                    <>
                      <Pressable
                        testID="beauty-report-business"
                        style={styles.actionPill}
                        onPress={onReportBusiness}
                        accessibilityLabel={t("beauty_report") || "Report"}
                      >
                        <Ionicons name="flag-outline" size={16} color={DARK} />
                      </Pressable>
                      <Pressable
                        testID="beauty-block-owner"
                        style={styles.actionPill}
                        onPress={onBlockOwner}
                        accessibilityLabel={t("beauty_block") || "Block"}
                      >
                        <Ionicons name="hand-left-outline" size={16} color={DARK} />
                      </Pressable>
                    </>
                  ) : null}
                </View>

                {error ? <Text style={styles.err}>{error}</Text> : null}

                <View style={styles.tabScroll}>
                  {tabs.map((item) => {
                    const active = tab === item.id;
                    return (
                      <Pressable
                        key={item.id}
                        style={[styles.tab, active && styles.tabOn]}
                        onPress={() => setTab(item.id)}
                      >
                        <Text style={[styles.tabText, active && styles.tabTextOn]}>{item.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {isOwner && (tab === "services" || tab === "models") ? (
                  <Pressable style={styles.actionPill} onPress={() => openMenu(false)}>
                    <Text style={styles.actionText}>{t("beauty_manageMenu")}</Text>
                  </Pressable>
                ) : null}

                {tab === "services" && !menu.length ? (
                  <Text style={styles.muted}>{t("beauty_noMenu")}</Text>
                ) : tab === "services" ? (
                  <>
                    <TextInput
                      style={styles.search}
                      value={search}
                      onChangeText={setSearch}
                      placeholder={t("beauty_searchServiceMenu")}
                      placeholderTextColor={MUTED}
                    />
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                      {BARBERSHOP_FILTER_CHIPS.map((chip) => {
                        const active = filter === chip.id;
                        return (
                          <Pressable
                            key={chip.id}
                            style={[styles.filterChip, active && styles.filterChipOn]}
                            onPress={() => setFilter(chip.id)}
                          >
                            <Ionicons name={chip.icon as any} size={14} color={active ? "#fff" : GREEN} />
                            <Text style={[styles.filterText, active && styles.filterTextOn]}>
                              {chip.id === "all"
                                ? (t("beauty_filterAll") || "All")
                                : (t(barbershopCategoryLabelKey(chip.id)) || chip.id)}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>

                    <Text style={styles.section}>
                      {t("beauty_popularServices") || "Popular Services"} ({filteredServices.length})
                    </Text>
                    {filteredServices.length === 0 ? (
                      <Text style={styles.muted}>{t("beauty_noMatches")}</Text>
                    ) : (
                      filteredServices.map((svc) => (
                        <View
                          key={svc.id}
                          style={[
                            styles.serviceCard,
                            selectedServiceId === svc.id && styles.serviceCardSelected,
                          ]}
                          testID={`beauty-service-${svc.id}`}
                        >
                          <Pressable onPress={() => selectService(svc)}>
                            {svc.imageUrl ? (
                              <Image source={{ uri: svc.imageUrl }} style={styles.svcImg} />
                            ) : (
                              <View style={[styles.svcImg, styles.heroPlaceholder]}>
                                <Ionicons name="cut-outline" size={22} color={MUTED} />
                              </View>
                            )}
                          </Pressable>
                          <Pressable style={{ flex: 1, gap: 3 }} onPress={() => selectService(svc)}>
                            <Text style={styles.svcName} numberOfLines={2}>{svc.name}</Text>
                            {svc.description ? (
                              <Text style={styles.svcDesc} numberOfLines={2}>{svc.description}</Text>
                            ) : null}
                            <View style={styles.metaRow}>
                              <Ionicons name="time-outline" size={13} color={MUTED} />
                              <Text style={styles.muted}>{svc.durationMinutes} min</Text>
                            </View>
                          </Pressable>
                          <View style={{ alignItems: "flex-end", gap: 8 }}>
                            <Text style={styles.price}>
                              {formatBeautyMoney(svc.price, svc.currency)}
                            </Text>
                            {!isOwner ? <>
                            <Pressable
                              style={styles.messageBtnSmall}
                              onPress={() => void onMessage(svc.id)}
                              testID={`beauty-service-message-${svc.id}`}
                            >
                              <Text style={styles.messageBtnSmallText}>
                                {t("beauty_message") || "Message"}
                              </Text>
                            </Pressable>
                            <Pressable style={styles.bookBtn} onPress={() => bookService(svc)}>
                              <Text style={styles.bookBtnText}>{t("beauty_book") || "Book"}</Text>
                            </Pressable>
                            </> : null}
                          </View>
                        </View>
                      ))
                    )}
                  </>
                ) : null}

                {tab === "models" ? (
                  models.length === 0 ? (
                    <Text style={styles.muted}>
                      {t("beauty_noLooks")}
                    </Text>
                  ) : (
                    <View style={styles.portfolioGrid} testID="beauty-models-grid">
                      {models.map((svc) => (
                        <View
                          key={svc.id}
                          style={[
                            styles.modelCard,
                            selectedServiceId === svc.id && styles.modelCardSelected,
                          ]}
                          testID={`beauty-model-${svc.id}`}
                        >
                          <Pressable
                            onPress={() => selectService(svc)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: selectedServiceId === svc.id }}
                            accessibilityLabel={
                              t("beauty_selectModel") || `Select ${svc.name}`
                            }
                          >
                            {svc.imageUrl ? (
                              <Image source={{ uri: svc.imageUrl }} style={styles.modelImg} />
                            ) : (
                              <View style={[styles.modelImg, styles.heroPlaceholder]} />
                            )}
                            <Text style={styles.modelName} numberOfLines={2}>
                              {svc.name}
                            </Text>
                            <Text style={styles.modelMeta}>
                              {formatBeautyMoney(svc.price, svc.currency)} · {svc.durationMinutes} min
                            </Text>
                          </Pressable>
                          <View style={styles.modelActions}>
                            {!isOwner ? <>
                            <Pressable
                              style={styles.modelMsgPill}
                              onPress={() => void onMessage(svc.id)}
                              testID={`beauty-model-message-${svc.id}`}
                            >
                              <Text style={styles.modelMsgText}>
                                {t("beauty_message") || "Message"}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={styles.modelBookPill}
                              onPress={() => bookService(svc)}
                              testID={`beauty-model-book-${svc.id}`}
                            >
                              <Text style={styles.modelBookText}>
                                {t("beauty_book") || "Book"}
                              </Text>
                            </Pressable>
                            </> : null}
                          </View>
                        </View>
                      ))}
                    </View>
                  )
                ) : null}

                {tab === "pros" ? (
                  (row.professionals || []).length === 0 ? (
                    <Text style={styles.muted}>{t("beauty_noStaff") || "No professionals listed."}</Text>
                  ) : (
                    (row.professionals || []).map((pro) => (
                      <View key={pro.id} style={styles.serviceCard}>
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
                    ))
                  )
                ) : null}

                {tab === "portfolio" ? (
                  portfolio.length === 0 ? (
                    <Text style={styles.muted}>{t("beauty_noPortfolio") || "No portfolio yet."}</Text>
                  ) : (
                    <View style={styles.portfolioGrid}>
                      {portfolio.map((item) => {
                        const title = String(item.title || "").trim().toLowerCase();
                        const matched = title
                          ? menu.find(
                              (s) =>
                                s.name.toLowerCase() === title
                                || title.includes(s.name.toLowerCase())
                                || s.name.toLowerCase().includes(title),
                            )
                          : undefined;
                        return (
                          <Pressable
                            key={item.id}
                            testID={`beauty-portfolio-${item.id}`}
                            onPress={() => {
                              if (matched) {
                                bookService(matched);
                                return;
                              }
                              setGalleryUrl(item.mediaUrl || null);
                            }}
                            onLongPress={() => setGalleryUrl(item.mediaUrl || null)}
                          >
                            <Image source={{ uri: item.mediaUrl as string }} style={styles.portfolioImg} />
                          </Pressable>
                        );
                      })}
                    </View>
                  )
                ) : null}

                {tab === "reviews" ? (
                  reviews.length === 0 ? (
                    <Text style={styles.muted}>{t("beauty_noReviews") || "No reviews yet."}</Text>
                  ) : (
                    reviews.map((rev) => (
                      <View key={rev.id} style={styles.serviceCard}>
                        <View style={{ flex: 1, gap: 4 }}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                            <Text style={styles.svcName}>★ {rev.overallRating.toFixed(1)}</Text>
                            {token ? (
                              <View style={{ flexDirection: "row", gap: 10 }}>
                                <Pressable
                                  testID={`beauty-review-report-${rev.id}`}
                                  hitSlop={8}
                                  onPress={() =>
                                    Alert.alert(
                                      t("beauty_reportReview") || "Report review",
                                      t("beauty_reportReviewBody") || "Report this review as inappropriate?",
                                      [
                                        { text: t("common_cancel") || "Cancel", style: "cancel" },
                                        {
                                          text: t("beauty_report") || "Report",
                                          style: "destructive",
                                          onPress: () =>
                                            void reportContent(
                                              {
                                                targetType: "beauty_review",
                                                targetId: rev.id,
                                                reason: "Inappropriate beauty review",
                                              },
                                              token,
                                            )
                                              .then(() =>
                                                Alert.alert(
                                                  t("beauty_reported") || "Reported",
                                                  t("beauty_reportedBody") ||
                                                    "Thanks — moderators will review.",
                                                ),
                                              )
                                              .catch((e: unknown) =>
                                                Alert.alert(
                                                  t("beauty_reportFailed") || "Report failed",
                                                  e instanceof Error ? e.message : "Try again",
                                                ),
                                              ),
                                        },
                                      ],
                                    )
                                  }
                                >
                                  <Ionicons name="flag-outline" size={16} color={MUTED} />
                                </Pressable>
                                {rev.userId ? (
                                  <Pressable
                                    testID={`beauty-review-block-${rev.id}`}
                                    hitSlop={8}
                                    onPress={() =>
                                      Alert.alert(
                                        t("beauty_blockUser") || "Block user",
                                        t("beauty_blockUserBody") ||
                                          "Block this reviewer? You will no longer see their activity.",
                                        [
                                          { text: t("common_cancel") || "Cancel", style: "cancel" },
                                          {
                                            text: t("common_block") || "Block",
                                            style: "destructive",
                                            onPress: () =>
                                              void blockUser(Number(rev.userId), token)
                                                .then(() =>
                                                  Alert.alert(
                                                    t("beauty_blocked") || "Blocked",
                                                    t("beauty_blockedBody") || "User blocked.",
                                                  ),
                                                )
                                                .catch((e: unknown) =>
                                                  Alert.alert(
                                                    t("beauty_blockFailed") || "Block failed",
                                                    e instanceof Error ? e.message : "Try again",
                                                  ),
                                                ),
                                          },
                                        ],
                                      )
                                    }
                                  >
                                    <Ionicons name="hand-left-outline" size={16} color={MUTED} />
                                  </Pressable>
                                ) : null}
                              </View>
                            ) : null}
                          </View>
                          {rev.comment ? <Text style={styles.svcDesc}>{rev.comment}</Text> : null}
                          {rev.ownerReply ? (
                            <Text style={styles.muted}>
                              {t("beauty_ownerReply") || "Owner"}: {rev.ownerReply}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    ))
                  )
                ) : null}

                {tab === "hours" ? (
                  hoursLabel.length === 0 ? (
                    <Text style={styles.muted}>{t("beauty_noHours") || "Hours not listed."}</Text>
                  ) : (
                    hoursLabel.map((line) => (
                      <Text key={line} style={styles.hoursLine}>{line}</Text>
                    ))
                  )
                ) : null}
              </View>
            </>
          )}
        </ScrollView>

        {row && !loading ? (
          <View style={styles.stickyFooter}>
            <Pressable
              style={styles.stickyBook}
              testID={isOwner ? "beauty-profile-add-model" : "beauty-profile-action"}
              disabled={busy === "msg"}
              onPress={() => {
                if (isOwner) return openMenu(true);
                const choices = tab === "services" ? filteredServices : tab === "models" ? models : menu;
                const service = choices.find(s => s.id === selectedServiceId) ?? choices[0];
                if (service) return bookService(service);
                if (tab === "services" && menu.length) {
                  setSearch("");
                  setFilter("all");
                  return;
                }
                void onMessage();
              }}
            >
              <Ionicons name={isOwner ? "add-circle-outline" : !menu.length || (tab === "models" && !models.length) ? "chatbubble-outline" : "calendar-outline"} size={18} color="#fff" />
              <Text style={styles.stickyBookText}>
                {isOwner ? t("beauty_addModel")
                  : tab === "models" && !models.length ? t("beauty_sendReference")
                  : !menu.length ? t("beauty_message")
                  : tab === "services" && !filteredServices.length ? t("beauty_services")
                  : t("beauty_bookAppointment")}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <Modal visible={!!galleryUrl} transparent animationType="fade" onRequestClose={() => setGalleryUrl(null)}>
        <Pressable style={styles.galleryBackdrop} onPress={() => setGalleryUrl(null)}>
          {galleryUrl ? (
            <Image source={{ uri: galleryUrl }} style={styles.galleryImg} resizeMode="contain" />
          ) : null}
        </Pressable>
      </Modal>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    height: 200,
    backgroundColor: BORDER,
    overflow: "hidden",
  },
  heroImg: { width: "100%", height: "100%" },
  heroPlaceholder: { backgroundColor: BORDER, alignItems: "center", justifyContent: "center" },
  coverCounter: {
    position: "absolute",
    right: 12,
    bottom: 12,
    backgroundColor: "#00000099",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  coverCounterText: { color: "#fff", fontSize: 11, fontWeight: "700" },
  coverNav: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 8,
  },
  coverNavBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#00000066",
    alignItems: "center",
    justifyContent: "center",
  },
  cardPad: { padding: 14, gap: 12, backgroundColor: BG },
  identityRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: "#fff",
    backgroundColor: BORDER,
    marginTop: -28,
  },
  identityText: {
    flex: 1,
    gap: 4,
    // Clears the cover edge (logo overlap is 28px) so the name never sits on the banner.
    paddingTop: 32,
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { fontSize: 20, fontWeight: "800", color: DARK, flexShrink: 1 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { color: MUTED, fontSize: 12 },
  openPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: LIGHT_GREEN,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  closedPill: { backgroundColor: "#F1F5F9" },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: GREEN },
  openText: { fontSize: 11, fontWeight: "700", color: DARK_GREEN },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#fff",
  },
  actionText: { fontSize: 12, fontWeight: "700", color: DARK },
  tabScroll: { flexDirection: "row", flexWrap: "wrap", rowGap: 4 },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: 4,
    borderRadius: 999,
  },
  tabOn: { backgroundColor: LIGHT_GREEN },
  tabText: { fontSize: 13, fontWeight: "600", color: MUTED },
  tabTextOn: { color: DARK_GREEN, fontWeight: "800" },
  search: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: "#fff",
    color: DARK,
  },
  filterRow: { gap: 8, paddingVertical: 4 },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#fff",
  },
  filterChipOn: { backgroundColor: GREEN, borderColor: GREEN },
  filterText: { fontSize: 12, fontWeight: "700", color: DARK },
  filterTextOn: { color: "#fff" },
  section: { fontSize: 16, fontWeight: "800", color: DARK, marginTop: 4 },
  serviceCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 9,
  },
  serviceCardSelected: {
    borderColor: GREEN,
    backgroundColor: LIGHT_GREEN,
  },
  svcImg: { width: 78, height: 84, borderRadius: 10 },
  svcName: { fontSize: 15, fontWeight: "800", color: DARK },
  svcDesc: { fontSize: 12, color: MUTED, lineHeight: 16 },
  muted: { fontSize: 12, color: MUTED },
  price: { fontSize: 15, fontWeight: "800", color: GREEN },
  messageBtnSmall: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: GREEN,
    minHeight: 34,
    minWidth: 68,
    borderRadius: 17,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  messageBtnSmallText: { color: GREEN, fontWeight: "700", fontSize: 12 },
  bookBtn: {
    backgroundColor: GREEN,
    minHeight: 40,
    minWidth: 68,
    borderRadius: 20,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  bookBtnText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  proPhoto: { width: 52, height: 52, borderRadius: 26 },
  portfolioGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  portfolioImg: { width: 108, height: 108, borderRadius: 12, backgroundColor: BORDER },
  modelCard: {
    width: "47.5%",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    overflow: "hidden",
    paddingBottom: 10,
  },
  modelCardSelected: {
    borderColor: GREEN,
    backgroundColor: LIGHT_GREEN,
  },
  modelImg: { width: "100%", height: 140, backgroundColor: BORDER },
  modelName: {
    fontSize: 13,
    fontWeight: "800",
    color: DARK,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  modelMeta: {
    fontSize: 11,
    color: MUTED,
    paddingHorizontal: 10,
    marginTop: 2,
  },
  modelActions: {
    marginTop: 8,
    marginHorizontal: 10,
    gap: 6,
  },
  modelMsgPill: {
    minHeight: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: GREEN,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  modelMsgText: { color: GREEN, fontWeight: "800", fontSize: 12 },
  modelBookPill: {
    minHeight: 34,
    borderRadius: 17,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  modelBookText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  hoursLine: { fontSize: 13, color: DARK, marginBottom: 4 },
  stickyFooter: {
    paddingBottom: 10,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  stickyBook: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: BURGUNDY,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  stickyBookText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  galleryBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  galleryImg: { width: "100%", height: "80%" },
  err: { color: "#b91c1c", marginTop: 8 },
});
