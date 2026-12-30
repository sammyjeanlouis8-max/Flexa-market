/**
 * Promotional Videos — native TikTok-parity vertical feed (iOS + Android).
 * Edge-to-edge COVER video, compact engagement rail, shopping pill, green accents only.
 */
import { getOrCreateBoostGuestId } from "@/lib/boostGuestId";
import { Feather } from "@expo/vector-icons";
import { Audio, ResizeMode, Video, AVPlaybackStatus } from "expo-av";
import { Image } from "expo-image";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Easing,
  FlatList,
  Modal,
  Pressable,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  ViewToken,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import PromoVideoCommentsSheet from "@/components/videos/PromoVideoCommentsSheet";
import PromoVideosBottomNav from "@/components/videos/PromoVideosBottomNav";
import { addFavorite, removeFavorite } from "@/lib/favoritesApi";
import { createConversation } from "@/lib/chatApi";
import { followShop, unfollowShop } from "@/lib/shopApi";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { blockUser } from "@/lib/engagementApi";
import {
  buildPromoShareUrl,
  fetchVideosFeed,
  isLiveBoost,
  formatCompactCount,
  reportListing,
  savePromoVideo,
  sellerHandle,
  sharePromoVideo,
  trackBuyClick,
  trackVideoImpression,
  unsavePromoVideo,
  type FeedSort,
  type PromoVideo,
} from "@/lib/videosApi";
import { useScreenText } from "@/hooks/useScreenText";

type HubTab = "following" | "foryou" | "trending";

function tabToSort(tab: HubTab): FeedSort {
  if (tab === "following") return "following";
  if (tab === "trending") return "trending";
  return "all";
}

function formatMoney(price?: number | null, currency?: string | null): string {
  if (price == null || !Number.isFinite(Number(price))) return "";
  const cur = (currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: cur,
      maximumFractionDigits: 2,
    }).format(Number(price));
  } catch {
    return `${Number(price).toFixed(2)} ${cur}`;
  }
}

type FeedItemProps = {
  item: PromoVideo;
  index: number;
  active: boolean;
  height: number;
  muted: boolean;
  onToggleMute: () => void;
  onOpenComments: (v: PromoVideo) => void;
  onOpenMenu: (v: PromoVideo) => void;
  onUpdate: (id: number, patch: Partial<PromoVideo>) => void;
  playbackPositions: React.MutableRefObject<Record<number, number>>;
};

function FeedItem({
  item,
  active,
  height,
  muted,
  onToggleMute,
  onOpenComments,
  onOpenMenu,
  onUpdate,
  playbackPositions,
}: FeedItemProps) {
  const tr = useScreenText();
  const router = useRouter();
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const { country } = useMarketplace();
  const videoRef = useRef<Video>(null);
  const [paused, setPaused] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const lastTap = useRef(0);
  const impressed = useRef(false);
  const spinAnim = useRef(new Animated.Value(0)).current;

  const listingId = item.listingId || item.id;
  const uri = resolveMediaUrl(item.videoUrl) || item.videoUrl || "";
  const thumb = resolveMediaUrl(item.thumbnail || item.thumbnailUrl) || undefined;
  const isOwner = !!user?.id && !!item.sellerId && user.id === item.sellerId;
  const desc = (item.description || item.title || "").trim();
  const longDesc = desc.length > 72;

  const hardStop = useCallback(async () => {
    const player = videoRef.current;
    if (!player) return;
    try {
      await player.pauseAsync();
      await player.setStatusAsync({ shouldPlay: false });
    } catch {
      /* already stopped / unloaded */
    }
  }, []);

  useEffect(() => {
    if (!active) {
      void hardStop();
      return;
    }
    if (!paused) {
      void videoRef.current?.playAsync().catch(() => {});
    }
  }, [active, hardStop, listingId, paused, token]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") void hardStop();
      else if (active && !paused) void videoRef.current?.playAsync().catch(() => {});
    });
    return () => sub.remove();
  }, [active, hardStop, paused]);

  // Stack screens stay mounted after back — unload so audio cannot leak to Home.
  useEffect(() => {
    return () => {
      const player = videoRef.current;
      if (!player) return;
      void (async () => {
        try {
          await player.pauseAsync();
          await player.unloadAsync();
        } catch {
          /* ignore */
        }
      })();
    };
  }, []);

  useEffect(() => {
    if (!active || paused) {
      spinAnim.stopAnimation();
      return;
    }
    spinAnim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 8000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, paused, spinAnim]);

  const onStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded) return;
    if (active && status.isPlaying && status.positionMillis >= 1000 && !impressed.current && listingId) {
      impressed.current = true;
      void trackVideoImpression(listingId, { token, country: country || undefined, played: true });
    }
    const posSec = (status.positionMillis || 0) / 1000;
    const durSec = (status.durationMillis || 0) / 1000;
    setPosition(posSec);
    setDuration(durSec);
    playbackPositions.current[listingId] = posSec;
    if (status.didJustFinish && active && !paused) {
      void videoRef.current?.setPositionAsync(0);
      void videoRef.current?.playAsync().catch(() => {});
    }
  };

  const togglePlay = () => {
    setPaused((p) => {
      const next = !p;
      if (next) void videoRef.current?.pauseAsync();
      else void videoRef.current?.playAsync().catch(() => {});
      return next;
    });
  };

  const onTapVideo = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      lastTap.current = 0;
      void toggleLike(true);
      return;
    }
    lastTap.current = now;
    setTimeout(() => {
      if (Date.now() - lastTap.current >= 260) togglePlay();
    }, 260);
  };

  const requireAuth = () => {
    router.push({ pathname: "/auth/login", params: { next: "/videos" } } as any);
  };

  const toggleLike = async (forceLike = false) => {
    if (!token) {
      requireAuth();
      return;
    }
    if (likeBusy) return;
    const wasLiked = !!item.isLiked;
    if (forceLike && wasLiked) return;
    const nextLiked = forceLike ? true : !wasLiked;
    const prevCount = item.likeCount || 0;
    onUpdate(item.id, {
      isLiked: nextLiked,
      likeCount: Math.max(0, prevCount + (nextLiked ? 1 : -1)),
    });
    setLikeBusy(true);
    try {
      if (nextLiked) await addFavorite(listingId, { token });
      else await removeFavorite(listingId, { token });
    } catch {
      onUpdate(item.id, { isLiked: wasLiked, likeCount: prevCount });
    } finally {
      setLikeBusy(false);
    }
  };

  const toggleFollow = async () => {
    if (!item.sellerId) return;
    if (!token) {
      requireAuth();
      return;
    }
    if (isOwner) {
      Alert.alert(t("pvSelfFollow"));
      return;
    }
    if (followBusy) return;
    const was = !!item.sellerIsFollowing;
    onUpdate(item.id, { sellerIsFollowing: !was });
    setFollowBusy(true);
    try {
      if (was) await unfollowShop(item.sellerId, { token });
      else await followShop(item.sellerId, { token });
    } catch {
      onUpdate(item.id, { sellerIsFollowing: was });
    } finally {
      setFollowBusy(false);
    }
  };

  const openSeller = () => {
    if (!item.sellerId) return;
    void videoRef.current?.pauseAsync();
    setPaused(true);
    router.push(`/shop/${item.sellerId}` as any);
  };

  const openProduct = () => {
    if (item.isVideoOnly) return;
    void trackBuyClick(listingId, { token });
    void videoRef.current?.pauseAsync();
    setPaused(true);
    router.push(`/listing/${listingId}` as any);
  };

  const openMessage = async () => {
    if (isOwner) {
      router.push("/my-videos" as any);
      return;
    }
    if (!token) {
      requireAuth();
      return;
    }
    if (!item.sellerId) return;
    void videoRef.current?.pauseAsync();
    setPaused(true);
    try {
      const conv = await createConversation(
        { listingId, sellerId: item.sellerId },
        { token },
      );
      router.push({
        pathname: "/chat/[id]",
        params: {
          id: String(conv.id),
          draft: item.isVideoOnly
            ? `Hi — I saw your promotional video "${item.title || ""}" on Flexa Market.`
            : `Hi — I'm interested in "${item.title || ""}" from your promo video.`,
        },
      } as any);
    } catch {
      router.push({
        pathname: "/chat/[id]",
        params: {
          id: String(item.sellerId),
          draft: `Hi — I'm interested in "${item.title || ""}" from your promo video.`,
        },
      } as any);
    }
  };

  const toggleSave = async () => {
    if (!token) {
      requireAuth();
      return;
    }
    if (saveBusy) return;
    const was = !!item.isSaved;
    const prev = item.saveCount || 0;
    onUpdate(item.id, {
      isSaved: !was,
      saveCount: Math.max(0, prev + (was ? -1 : 1)),
    });
    setSaveBusy(true);
    try {
      if (was) await unsavePromoVideo(listingId, { token });
      else await savePromoVideo(listingId, { token });
    } catch {
      onUpdate(item.id, { isSaved: was, saveCount: prev });
    } finally {
      setSaveBusy(false);
    }
  };

  const seekRatio = duration > 0 ? Math.min(1, position / duration) : 0;
  const spin = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  const priceLabel = formatMoney(item.price, item.currency);
  const shopLabel = !item.isVideoOnly
    ? [t("pvShop"), item.title, priceLabel].filter(Boolean).join(" · ")
    : null;

  return (
    <View style={{ height, backgroundColor: "#000" }}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onTapVideo} testID={`promo-feed-video-${item.id}`}>
        {uri ? (
          <Video
            ref={videoRef}
            style={StyleSheet.absoluteFill}
            source={{ uri }}
            resizeMode={ResizeMode.COVER}
            shouldPlay={active && !paused}
            isLooping
            isMuted={muted || !active}
            volume={active && !muted ? 1 : 0}
            posterSource={thumb ? { uri: thumb } : undefined}
            usePoster={!!thumb}
            onPlaybackStatusUpdate={onStatus}
          />
        ) : (
          <View style={styles.missing}>
            <Text style={styles.missingText}>{t("pvUnavailable")}</Text>
          </View>
        )}
      </Pressable>

      {paused ? (
        <View pointerEvents="none" style={styles.playOverlay}>
          <View style={styles.playCircle}>
            <Feather name="play" size={34} color="#FFFFFF" />
          </View>
        </View>
      ) : null}

      {/* Right engagement rail — TikTok compact */}
      <View style={styles.rail}>
        <Pressable onPress={openSeller} accessibilityRole="button" accessibilityLabel={item.sellerName || t("seller")} testID={`promo-seller-avatar-${item.id}`}>
          {item.sellerAvatar ? (
            <Image source={{ uri: item.sellerAvatar }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Feather name="user" size={18} color="#fff" />
            </View>
          )}
        </Pressable>
        {!isOwner ? (
          <Pressable
            style={styles.followTarget}
            accessibilityRole="button"
            accessibilityLabel={item.sellerIsFollowing ? t("pvUnfollow") : t("pvFollow")}
            accessibilityState={{ selected: !!item.sellerIsFollowing, disabled: followBusy }}
            disabled={followBusy}
            onPress={() => void toggleFollow()}
            testID={`promo-follow-icon-${item.id}`}
          >
            <View style={[styles.plusBadge, item.sellerIsFollowing && styles.plusBadgeDone]}>
              <Feather name={item.sellerIsFollowing ? "check" : "plus"} size={18}
                color={item.sellerIsFollowing ? "#0F172A" : "#fff"} />
            </View>
          </Pressable>
        ) : null}

        <Pressable style={styles.railBtn} onPress={() => void toggleLike(false)} testID={`promo-like-${item.id}`}>
          <View style={styles.railIcon}>
            <Feather name="heart" size={28} color={item.isLiked ? "#EF4444" : "#FFFFFF"} />
          </View>
          <Text style={styles.railCount}>{formatCompactCount(item.likeCount)}</Text>
        </Pressable>

        <Pressable
          style={styles.railBtn}
          onPress={() => onOpenComments(item)}
          testID={`promo-comment-${item.id}`}
        >
          <View style={styles.railIcon}>
            <Feather name="message-circle" size={27} color="#FFFFFF" />
          </View>
          <Text style={styles.railCount}>{formatCompactCount(item.commentCount)}</Text>
        </Pressable>

        <Pressable style={styles.railBtn} onPress={() => void toggleSave()} testID={`promo-save-${item.id}`}>
          <View style={styles.railIcon}>
            <Feather name="bookmark" size={26} color={item.isSaved ? "#FBBF24" : "#FFFFFF"} />
          </View>
          <Text style={styles.railCount}>
            {(item.saveCount || 0) > 0 ? formatCompactCount(item.saveCount) : t("pvSave")}
          </Text>
        </Pressable>

        <Pressable
          style={styles.railBtn}
          onPress={async () => {
            const url = buildPromoShareUrl(listingId);
            void sharePromoVideo(listingId, { token });
            onUpdate(item.id, { sharesCount: (item.sharesCount || 0) + 1 });
            try {
              await Share.share({ message: `${item.title || "Flexa Market"}\n${url}`, url });
            } catch {
              /* dismissed */
            }
          }}
          testID={`promo-share-${item.id}`}
        >
          <View style={styles.railIcon}>
            <Feather name="share" size={25} color="#FFFFFF" />
          </View>
          <Text style={styles.railCount}>{formatCompactCount(item.sharesCount)}</Text>
        </Pressable>

        <Pressable accessibilityRole="button" accessibilityLabel={tr("More options")} style={styles.railBtn} onPress={() => onOpenMenu(item)} testID={`promo-more-${item.id}`}>
          <View style={styles.railIcon}>
            <Feather name="more-horizontal" size={24} color="#FFFFFF" />
          </View>
        </Pressable>

        <Pressable onPress={onToggleMute} style={styles.discWrap} testID={`promo-mute-${item.id}`}>
          <Animated.View style={[styles.disc, { transform: [{ rotate: spin }] }]}>
            {item.sellerAvatar ? (
              <Image source={{ uri: item.sellerAvatar }} style={styles.discInner} />
            ) : (
              <View style={[styles.discInner, styles.avatarEmpty]}>
                <Feather name="music" size={14} color="#fff" />
              </View>
            )}
          </Animated.View>
        </Pressable>
      </View>

      {/* Bottom info — TikTok exact compact stack */}
      <View style={styles.info}>
        {shopLabel ? (
          <Pressable style={styles.shopPill} onPress={openProduct} testID={`promo-product-card-${item.id}`}>
            <Feather name="shopping-bag" size={13} color="#F97316" />
            <Text style={styles.shopPillText} numberOfLines={1}>
              {shopLabel}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.handleRow}>
          <Pressable testID="auto-videos-2ab104e5" onPress={openSeller} style={styles.handlePress}>
            <Text style={styles.handle}>{sellerHandle(item.sellerName, item.sellerId)}</Text>
            {item.sellerIsVerified ? (
              <Feather name="check-circle" size={14} color={colors.flexaGreen} />
            ) : null}
          </Pressable>
          {!isOwner ? (
            <Pressable
              style={styles.followChip}
              onPress={() => void openMessage()}
              testID={`promo-message-${item.id}`}
            >
              <Feather name="send" size={11} color="#fff" />
              <Text style={styles.followChipText}>{t("pvMessage")}</Text>
            </Pressable>
          ) : (
            <Pressable
              testID="auto-videos-fcddae57"
              style={styles.followChip}
              onPress={() => router.push("/my-videos" as any)}
            >
              <Text style={styles.followChipText}>{t("pvOwnerManage")}</Text>
            </Pressable>
          )}
        </View>

        {!!desc && (
          <Pressable testID="auto-videos-7ff55cf3" onPress={() => longDesc && setExpanded((e) => !e)}>
            <Text style={styles.caption} numberOfLines={expanded ? undefined : 2}>
              {expanded || !longDesc ? desc : `${desc.slice(0, 72)}`}
              {longDesc ? (
                <Text style={styles.moreLink}>
                  {expanded ? t("pvLessDesc") : t("pvMoreDesc")}
                </Text>
              ) : null}
            </Text>
          </Pressable>
        )}

        {!item.isVideoOnly ? (
          <Pressable onPress={openProduct} testID={`promo-view-product-${item.id}`}>
            <Text style={styles.priceInline}>{priceLabel || t("pvViewProduct")}</Text>
          </Pressable>
        ) : (
          <Pressable testID="auto-videos-c7c7f8c1" onPress={openSeller}>
            <Text style={styles.priceInline}>{t("pvViewSeller")}</Text>
          </Pressable>
        )}
      </View>

      {/* Thin TikTok scrubber — no timestamps / fullscreen chrome */}
      <View style={styles.progressTrack} pointerEvents="none">
        <View style={[styles.progressFill, { width: `${seekRatio * 100}%` }]} />
      </View>
    </View>
  );
}

export default function VideosScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ tab?: string; selected?: string; q?: string }>();

  const initialTab: HubTab =
    params.tab === "following"
      ? "following"
      : params.tab === "trending"
        ? "trending"
        : "foryou";

  const [tab, setTab] = useState<HubTab>(initialTab);
  const [videos, setVideos] = useState<PromoVideo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  /** Stack keeps /videos mounted after back — gate playback on focus. */
  const [screenFocused, setScreenFocused] = useState(true);
  const [commentsVideo, setCommentsVideo] = useState<PromoVideo | null>(null);
  const [menuVideo, setMenuVideo] = useState<PromoVideo | null>(null);
  const [searchOpen, setSearchOpen] = useState(!!params.q);
  const [searchQ, setSearchQ] = useState(String(params.q || ""));
  const [searchResults, setSearchResults] = useState<PromoVideo[] | null>(null);
  const [searching, setSearching] = useState(false);
  const seedRef = useRef(Math.floor(Math.random() * 10_000) + 1);
  const playbackPositions = useRef<Record<number, number>>({});
  const listRef = useRef<FlatList<PromoVideo>>(null);
  const videosRef = useRef<PromoVideo[]>([]);
  videosRef.current = videos;

  // Full-bleed TikTok pages — chrome overlays the video (header + dark bottom nav).
  const feedHeight = Math.max(480, winH);

  const updateVideo = useCallback((id: number, patch: Partial<PromoVideo>) => {
    setVideos((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)));
  }, []);

  const feedRequest = useRef<AbortController | null>(null);
  const load = useCallback(
    async (mode: "initial" | "refresh" | "more" = "initial") => {
      if (mode === "more" && feedRequest.current) return;
      feedRequest.current?.abort();
      feedRequest.current = null;
      if (tab === "following" && !token) {
        setVideos([]);
        setError(null);
        setLoading(false);
        setHasMore(false);
        return;
      }
      const request = new AbortController();
      feedRequest.current = request;
      const timeout = setTimeout(() => request.abort(), 15000);
      if (mode === "more") setLoadingMore(true);
      else if (mode === "initial") setLoading(true);
      try {
        const nextPage = mode === "more" ? page + 1 : 1;
        const exclude =
          mode === "more"
            ? videosRef.current.map((v) => v.id).slice(-40)
            : undefined;
        const viewerKey = token ? undefined : await getOrCreateBoostGuestId();
        const data = await fetchVideosFeed(
          {
            country,
            page: nextPage,
            limit: 8,
            sort: tabToSort(tab),
            seed: seedRef.current,
            viewerKey,
            exclude,
            selected: params.selected ? Number(params.selected) : undefined,
          },
          { token, signal: request.signal },
        );
        if (feedRequest.current !== request) return;
        const incoming = data.videos;
        setVideos((prev) => {
          if (mode !== "more") return incoming;
          const seen = new Set(prev.map((v) => v.id));
          return [...prev, ...incoming.filter((v) => !seen.has(v.id))];
        });
        setPage(nextPage);
        setHasMore(data.hasMore);
        setError(null);
        if (mode !== "more") setActiveIndex(0);
      } catch (e) {
        if (feedRequest.current !== request) return;
        setError(t("pvLoadError"));
        if (mode !== "more") setVideos([]);
      } finally {
        clearTimeout(timeout);
        if (feedRequest.current === request) {
          feedRequest.current = null;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [tab, token, country, page, params.selected, t],
  );

  useFocusEffect(
    useCallback(() => {
      setScreenFocused(true);
      // Promo feed takes audio focus — pause Flexa Music without clearing the queue.
      void import("@/lib/musicPlayer").then(({ yieldToExternalAudio }) =>
        yieldToExternalAudio("promo-videos-feed"),
      );
      void Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
      }).catch(() => {});
      void load("initial");
      return () => {
        // Back / blur: stop feed audio immediately (screen often stays mounted).
        feedRequest.current?.abort();
        feedRequest.current = null;
        setScreenFocused(false);
        void Audio.setAudioModeAsync({
          playsInSilentModeIOS: false,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
        }).catch(() => {});
        void import("@/lib/musicPlayer").then(
          async ({ applyMusicAudioSession, resumeAfterInterruption }) => {
            await applyMusicAudioSession();
            await resumeAfterInterruption("promo-videos-feed-end");
          },
        );
      };
      // intentionally only re-fetch when feed inputs change
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab, country, token]),
  );

  useEffect(() => {
    if (!screenFocused || !videos.length) return;
    const prune = () => {
      const now = Date.now();
      const remaining = videos.filter(video => isLiveBoost(video, now));
      if (remaining.length === videos.length) return;
      const same = remaining.findIndex(video => video.id === videos[activeIndex]?.id);
      const next = same >= 0 ? same : Math.max(0, Math.min(activeIndex, remaining.length - 1));
      setVideos(remaining);
      setActiveIndex(next);
      if (remaining.length) requestAnimationFrame(() =>
        listRef.current?.scrollToOffset({ offset: next * feedHeight, animated: false }));
    };
    const timer = setInterval(prune, 5000);
    const sub = AppState.addEventListener("change", state => { if (state === "active") prune(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [screenFocused, videos, activeIndex, feedHeight]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems.find((v) => v.isViewable);
      if (first?.index != null) setActiveIndex(first.index);
    },
  ).current;

  const viewabilityConfig = useMemo(
    () => ({ itemVisiblePercentThreshold: 80 }),
    [],
  );

  const runSearch = async () => {
    const q = searchQ.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    try {
      const data = await fetchVideosFeed(
        { country, page: 1, limit: 30, sort: "all", q },
        { token },
      );
      setSearchResults(data.videos);
    } catch (e) {
      Alert.alert(t("pvLoadError"), e instanceof Error ? e.message : undefined);
    } finally {
      setSearching(false);
    }
  };

  const openMenuAction = async (action: string) => {
    if (!menuVideo) return;
    const listingId = menuVideo.listingId || menuVideo.id;
    const isOwner = !!user?.id && user.id === menuVideo.sellerId;
    setMenuVideo(null);
    switch (action) {
      case "copy": {
        const url = buildPromoShareUrl(listingId);
        try {
          await Share.share({ message: url, url });
          Alert.alert(t("pvLinkCopied"));
        } catch {
          Alert.alert(t("pvCopyLink"), url);
        }
        break;
      }
      case "seller":
        if (menuVideo.sellerId) router.push(`/shop/${menuVideo.sellerId}` as any);
        break;
      case "report":
        if (!token) {
          router.push("/auth/login" as any);
          return;
        }
        try {
          await reportListing(listingId, "Inappropriate or abusive content", { token });
          Alert.alert(t("pvReportSent"));
        } catch (e) {
          Alert.alert(t("pvLoadError"), e instanceof Error ? e.message : undefined);
        }
        break;
      case "block":
        if (!token) {
          router.push("/auth/login" as any);
          return;
        }
        if (!menuVideo.sellerId || isOwner) return;
        try {
          await blockUser(Number(menuVideo.sellerId), token);
          setVideos((prev) => prev.filter((v) => v.sellerId !== menuVideo.sellerId));
          Alert.alert(t("pvBlockedTitle") || "Blocked", t("pvBlockedBody") || "Seller blocked.");
        } catch (e) {
          Alert.alert(t("pvLoadError"), e instanceof Error ? e.message : undefined);
        }
        break;
      case "hide":
      case "not_interested":
        setVideos((prev) => prev.filter((v) => v.id !== menuVideo.id));
        break;
      case "edit":
      case "manage":
        router.push("/boost-video" as any);
        break;
      case "stats":
        router.push("/boost-analytics" as any);
        break;
      case "my":
        router.push("/my-videos" as any);
        break;
      default:
        if (isOwner) router.push("/my-videos" as any);
        break;
    }
  };

  const tabs = [
    { id: "following" as const, label: t("pvFollowing") },
    { id: "foryou" as const, label: t("pvForYou") },
    { id: "trending" as const, label: t("pvTrending") },
  ];

  const emptyFollowing = tab === "following" && !token;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.flexaGreen} />
          </View>
        ) : emptyFollowing ? (
          <View style={styles.emptyWrap}>
            <Feather name="users" size={48} color={colors.flexaGreen} />
            <Text style={styles.emptyTitle}>{t("pvSignInRequired")}</Text>
            <Text style={styles.emptyHint}>{t("pvNoFollowing")}</Text>
            <Pressable testID="auto-videos-da04367c"
              style={styles.emptyPrimary}
              onPress={() => router.push("/auth/login" as any)}
            >
              <Text style={styles.emptyPrimaryText}>{t("loginBtn")}</Text>
            </Pressable>
          </View>
        ) : videos.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Feather name="video" size={48} color={colors.flexaGreen} />
            <Text style={styles.emptyTitle}>{error || t("pvEmptyTitle")}</Text>
            <Text style={styles.emptyHint}>{t("pvEmptyHint")}</Text>
            <Pressable
              style={styles.emptyPrimary}
              onPress={() => {
                if (!token) router.push("/auth/login" as any);
                else router.push("/boost-video" as any);
              }}
              testID="promo-empty-create"
            >
              <Text style={styles.emptyPrimaryText}>{t("pvCreateVideo")}</Text>
            </Pressable>
            <View style={styles.emptyRow}>
              <Pressable
                style={styles.emptySecondary}
                onPress={() => router.push("/my-videos" as any)}
                testID="promo-empty-my"
              >
                <Text style={styles.emptySecondaryText}>{t("pvMyVideos")}</Text>
              </Pressable>
              <Pressable
                style={styles.emptySecondary}
                onPress={() => router.push("/(tabs)/search" as any)}
                testID="promo-empty-explore"
              >
                <Text style={styles.emptySecondaryText}>{t("pvExploreProducts")}</Text>
              </Pressable>
            </View>
            {error ? (
              <Pressable testID="auto-videos-101baf3c" style={{ marginTop: 12 }} onPress={() => void load("initial")}>
                <Text style={styles.retry}>{t("pvRetry")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={videos}
            keyExtractor={(item) => String(item.id)}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            windowSize={3}
            pagingEnabled
            showsVerticalScrollIndicator={false}
            snapToInterval={feedHeight}
            snapToAlignment="start"
            disableIntervalMomentum
            decelerationRate="fast"
            getItemLayout={(_, index) => ({
              length: feedHeight,
              offset: feedHeight * index,
              index,
            })}
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={viewabilityConfig}
            onEndReached={() => {
              if (hasMore && !loadingMore && !error) void load("more");
            }}
            onEndReachedThreshold={0.6}
            ListFooterComponent={
              error ? (
                <Pressable accessibilityRole="button" style={{ padding: 16 }} onPress={() => void load("more")}>
                  <Text style={styles.retry}>{t("pvRetry")}</Text>
                </Pressable>
              ) : loadingMore ? (
                <ActivityIndicator color={colors.flexaGreen} style={{ marginVertical: 16 }} />
              ) : null
            }
            renderItem={({ item, index }) => (
              <FeedItem
                item={item}
                index={index}
                active={screenFocused && index === activeIndex}
                height={feedHeight}
                muted={muted || !screenFocused}
                onToggleMute={() => setMuted((m) => !m)}
                onOpenComments={setCommentsVideo}
                onOpenMenu={setMenuVideo}
                onUpdate={updateVideo}
                playbackPositions={playbackPositions}
              />
            )}
          />
        )}
      </View>

      {/* Overlay chrome — TikTok Shop: video edge-to-edge under status bar (no white header) */}
      <View pointerEvents="box-none" style={[styles.chromeTop, { paddingTop: insets.top }]}>
        <View style={styles.tabRow}>
          <Pressable
            hitSlop={4}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
            style={styles.iconBtn}
            accessibilityLabel={t("back")}
            testID="promo-videos-back"
          >
            <Feather name="chevron-left" size={28} color="#FFFFFF" />
          </Pressable>
          <View style={styles.tabsCenter}>
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setTab(item.id)}
                  style={styles.tab}
                  testID={`promo-tab-${item.id}`}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{item.label}</Text>
                  {active ? <View style={styles.tabUnderline} /> : <View style={styles.tabUnderlineSpacer} />}
                </Pressable>
              );
            })}
          </View>
          <Pressable
            hitSlop={4}
            onPress={() => setSearchOpen(true)}
            style={styles.iconBtn}
            accessibilityLabel={t("pvSearch")}
            testID="promo-videos-search"
          >
            <Feather name="search" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      <View style={styles.chromeBottom}>
        <PromoVideosBottomNav
          active="home"
          onAdd={() => {
            if (!token) router.push("/auth/login" as any);
            else router.push("/boost-video" as any);
          }}
        />
      </View>

      <PromoVideoCommentsSheet
        visible={!!commentsVideo}
        listingId={commentsVideo ? commentsVideo.listingId || commentsVideo.id : 0}
        commentCount={commentsVideo?.commentCount || 0}
        token={token}
        currentUserId={user?.id}
        onClose={() => setCommentsVideo(null)}
        onCountChange={(count) => {
          if (commentsVideo) updateVideo(commentsVideo.id, { commentCount: count });
        }}
        onRequireAuth={() => router.push("/auth/login" as any)}
      />

      <Modal visible={!!menuVideo} transparent animationType="fade" onRequestClose={() => setMenuVideo(null)}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-videos-5880fcee" style={styles.menuBackdrop} onPress={() => setMenuVideo(null)} />
        <View style={[styles.menuSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {(user?.id && menuVideo?.sellerId === user.id
            ? [
                ["edit", t("pvEditVideo")],
                ["stats", t("pvStats")],
                ["manage", t("pvManageCampaign")],
                ["my", t("pvMyVideos")],
                ["copy", t("pvCopyLink")],
              ]
            : [
                ["report", t("pvReport")],
                ["block", t("pvBlockSeller") || "Block seller"],
                ["not_interested", t("pvNotInterested")],
                ["hide", t("pvHide")],
                ["copy", t("pvCopyLink")],
                ["seller", t("pvViewSeller")],
              ]
          ).map(([key, label]) => (
            <Pressable
              key={key}
              style={styles.menuItem}
              onPress={() => void openMenuAction(key)}
              testID={`promo-menu-${key}`}
            >
              <Text style={styles.menuText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </Modal>

      <Modal visible={searchOpen} animationType="slide" onRequestClose={() => setSearchOpen(false)}>
        <View style={[styles.searchRoot, { paddingTop: insets.top + 8 }]}>
          <View style={styles.searchHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} hitSlop={4} testID="auto-videos-46cf550b" onPress={() => setSearchOpen(false)} style={styles.iconBtn}>
              <Feather name="arrow-left" size={22} color="#0F172A" />
            </Pressable>
            <TextInput
              style={styles.searchInput}
              value={searchQ}
              onChangeText={setSearchQ}
              placeholder={t("pvSearchPlaceholder")}
              placeholderTextColor="#94A3B8"
              autoFocus
              returnKeyType="search"
              onSubmitEditing={() => void runSearch()}
              testID="promo-search-input"
            />
            <Pressable testID="auto-videos-c8dc3571" onPress={() => void runSearch()} style={styles.searchGo}>
              <Text style={styles.searchGoText}>{t("pvSearch")}</Text>
            </Pressable>
          </View>
          {searching ? (
            <ActivityIndicator color={colors.flexaGreen} style={{ marginTop: 24 }} />
          ) : (
            <FlatList
              data={searchResults ?? []}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ padding: 16 }}
              ListEmptyComponent={
                searchResults ? (
                  <Text style={styles.emptyHint}>{t("searchNoResults")}</Text>
                ) : (
                  <Text style={styles.emptyHint}>{t("pvSearchPlaceholder")}</Text>
                )
              }
              renderItem={({ item }) => (
                <Pressable testID="auto-videos-86b586d4"
                  style={styles.searchCard}
                  onPress={() => {
                    setSearchOpen(false);
                    setTab("foryou");
                    setVideos((prev) => {
                      const rest = prev.filter((v) => v.id !== item.id);
                      return [item, ...rest];
                    });
                    setActiveIndex(0);
                    listRef.current?.scrollToOffset({ offset: 0, animated: false });
                  }}
                >
                  {item.thumbnail ? (
                    <Image source={{ uri: item.thumbnail }} style={styles.searchThumb} />
                  ) : (
                    <View style={[styles.searchThumb, styles.avatarEmpty]}>
                      <Feather name="video" size={18} color="#94A3B8" />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.searchTitle} numberOfLines={1}>
                      {item.title || tr("Video")}
                    </Text>
                    <Text style={styles.searchMeta} numberOfLines={1}>
                      {sellerHandle(item.sellerName, item.sellerId)}
                    </Text>
                  </View>
                </Pressable>
              )}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  chromeTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    backgroundColor: "transparent",
  },
  chromeBottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  tabRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 2,
    paddingBottom: 2,
    backgroundColor: "transparent",
  },
  tabsCenter: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "flex-end",
    gap: 14,
  },
  tab: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
    minHeight: 28,
  },
  tabText: {
    fontSize: 15,
    fontWeight: "700",
    color: "rgba(255,255,255,0.72)",
    textShadowColor: "rgba(0,0,0,0.7)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  tabTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
    textShadowRadius: 0,
  },
  tabUnderline: {
    marginTop: 4,
    height: 3,
    width: "72%",
    borderRadius: 2,
    backgroundColor: colors.flexaGreen,
  },
  tabUnderlineSpacer: {
    marginTop: 4,
    height: 3,
    width: "72%",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#000" },
  missing: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0F172A" },
  missingText: { color: "#fff", fontWeight: "700" },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  playCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 4,
  },
  rail: {
    position: "absolute",
    right: 8,
    bottom: 118,
    alignItems: "center",
    gap: 5,
    zIndex: 12,
  },
  followTarget: { width: 48, height: 48, justifyContent: "center", alignItems: "center" },
  avatar: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: "#fff" },
  avatarEmpty: { backgroundColor: "#334155", alignItems: "center", justifyContent: "center" },
  plusBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.flexaGreen,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#000",
  },
  plusBadgeDone: { backgroundColor: "#FFFFFF" },
  railBtn: {
    minHeight: 48,
    minWidth: 48, alignItems: "center", gap: 2 },
  railIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.28)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
  },
  railCount: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  discWrap: { marginTop: 4 },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 8,
    borderColor: "#1F2937",
    overflow: "hidden",
    backgroundColor: "#111827",
  },
  discInner: { width: "100%", height: "100%" },
  info: {
    position: "absolute",
    left: 12,
    right: 72,
    bottom: 78,
    gap: 6,
    zIndex: 10,
  },
  shopPill: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(15,23,42,0.55)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
  },
  shopPillText: { color: "#fff", fontSize: 12, fontWeight: "700", flexShrink: 1 },
  handleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  handlePress: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  handle: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15,
    textShadowColor: "rgba(0,0,0,0.55)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  followChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(0,0,0,0.35)",
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.22)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  followChipText: { color: "#FFFFFF", fontWeight: "800", fontSize: 11 },
  caption: {
    color: "#fff",
    fontSize: 13,
    lineHeight: 18,
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  moreLink: { color: "rgba(255,255,255,0.72)", fontWeight: "700" },
  priceInline: {
    color: "#FFFFFF",
    fontWeight: "900",
    fontSize: 14,
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  progressTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 70,
    height: 2,
    backgroundColor: "rgba(255,255,255,0.28)",
    overflow: "hidden",
    zIndex: 11,
  },
  progressFill: { height: "100%", backgroundColor: "#FFFFFF" },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    backgroundColor: "#000",
    gap: 10,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#FFFFFF",
    textAlign: "center",
    marginTop: 8,
  },
  emptyHint: { fontSize: 13, color: "rgba(255,255,255,0.65)", textAlign: "center", lineHeight: 18 },
  emptyPrimary: {
    marginTop: 8,
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  emptyPrimaryText: { color: "#fff", fontWeight: "800" },
  emptyRow: { flexDirection: "row", gap: 10, marginTop: 4 },
  emptySecondary: {
    borderWidth: 1.5,
    borderColor: colors.flexaGreen,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  emptySecondaryText: { color: colors.flexaGreen, fontWeight: "800", fontSize: 13 },
  retry: { color: colors.flexaGreen, fontWeight: "800" },
  menuBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)" },
  menuSheet: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 8,
  },
  menuItem: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  menuText: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  searchRoot: { flex: 1, backgroundColor: "#fff" },
  searchHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    gap: 4,
  },
  searchInput: {
    flex: 1,
    minHeight: 42,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
    color: "#0F172A",
  },
  searchGo: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchGoText: { color: colors.flexaGreen, fontWeight: "800" },
  searchCard: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  searchThumb: { width: 56, height: 72, borderRadius: 8, backgroundColor: "#E2E8F0" },
  searchTitle: { fontWeight: "800", color: "#0F172A", fontSize: 14 },
  searchMeta: { color: "#64748B", fontSize: 12, marginTop: 2 },
});
