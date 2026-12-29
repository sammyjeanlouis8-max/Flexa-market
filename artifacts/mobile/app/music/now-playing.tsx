/**
 * FULL player — charcoal / Flexa orange premium chrome.
 * Shares the single musicPlayer.ts engine; minimize returns to MINI without stopping.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import * as FileSystem from "expo-file-system/legacy";
import { TrackListRow } from "@/components/music/TrackRow";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  absoluteMusicUrl,
  addTrackToMyPlaylist,
  fetchMusicStreamUrl,
  fetchMyPlaylists,
  fetchTrackLikes,
  toggleTrackLike,
  type MusicPlaylist,
} from "@/lib/musicApi";
import {
  blockUser,
  fetchMusicComments,
  fetchMusicEngagement,
  formatCompactCount,
  postMusicComment,
  reportContent,
  toggleArtistFollow,
  toggleMusicDislike,
  type MusicEngagement,
} from "@/lib/engagementApi";
import {
  getMusicSleepEndsAt,
  getPlayerState,
  next,
  previous,
  seek,
  getMusicUiMode,
  setMusicChromeSuppressed,
  setMusicSleepTimer,
  setMusicUiMode,
  setRepeat,
  setShuffle,
  stopPlayer,
  subscribeMusicPlayer,
  togglePlayPause,
  type PlayerState,
} from "@/lib/musicPlayer";
import { musicTheme } from "@/lib/musicTheme";
import { useScreenText } from "@/hooks/useScreenText";

const LIKED_KEY = "flexa_music_liked_ids";

function fmt(ms: number) {
  if (!ms || ms < 0 || !Number.isFinite(ms)) return "0:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function NowPlayingScreen() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const { width: windowW, height: windowH } = useWindowDimensions();
  const router = useRouter();
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const [state, setState] = useState<PlayerState>(getPlayerState());
  const [liked, setLiked] = useState(false);
  const [eng, setEng] = useState<MusicEngagement | null>(null);
  const [showQueue, setShowQueue] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [showAddPlaylist, setShowAddPlaylist] = useState(false);
  const [myPlaylists, setMyPlaylists] = useState<MusicPlaylist[]>([]);
  const [comments, setComments] = useState<any[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const scrubWidth = useRef(1);
  const coverSize = Math.max(
    80,
    Math.min(340, windowW - 56, (windowH - insets.top - insets.bottom) * 0.39),
  );

  useEffect(() => {
    setMusicUiMode("full");
    const unsub = subscribeMusicPlayer(setState);
    return () => {
      unsub();
      // Leaving the full player (back gesture, deep link, module switch) must
      // restore mini chrome — otherwise GlobalMiniPlayer stays hidden forever.
      if (getMusicUiMode() === "full") setMusicUiMode("mini");
    };
  }, []);

  // Keep edge/floating vinyl from stacking over comments / queue / lyrics sheets.
  useEffect(() => {
    const overlayOpen = showComments || showQueue || showLyrics || showMore || showAddPlaylist;
    if (!overlayOpen) return;
    setMusicChromeSuppressed(true);
    return () => setMusicChromeSuppressed(false);
  }, [showComments, showQueue, showLyrics, showMore, showAddPlaylist]);

  useEffect(() => {
    const id = state.track?.id;
    if (!id) return;
    void fetchTrackLikes(id, { token }).then((lk) => setLiked(lk.liked)).catch(() => {});
    void fetchMusicEngagement(id, token).then(setEng).catch(() => setEng(null));
  }, [state.track?.id, token]);

  const track = state.track;
  const cover = track ? absoluteMusicUrl(track.cover_url) : null;
  const progress =
    state.durationMillis > 0 ? Math.min(1, state.positionMillis / state.durationMillis) : 0;
  const lyrics = (track as any)?.lyrics || (track as any)?.lyrics_text || "";

  const minimize = () => {
    setMusicUiMode("mini");
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/music");
  };

  const cycleRepeat = () => {
    const order: PlayerState["repeat"][] = ["off", "all", "one"];
    const i = order.indexOf(state.repeat);
    setRepeat(order[(i + 1) % order.length]);
  };

  const onFavorite = async () => {
    if (!track) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    try {
      const res = await toggleTrackLike(track.id, { token });
      setLiked(res.liked);
      setEng((prev) =>
        prev
          ? {
              ...prev,
              liked: res.liked,
              likeCount: (res as any).likeCount ?? (res as any).count ?? prev.likeCount,
              disliked: false,
            }
          : prev,
      );
      const raw = await AsyncStorage.getItem(LIKED_KEY);
      const ids: number[] = raw ? JSON.parse(raw) : [];
      const nextIds = res.liked
        ? [track.id, ...ids.filter((x) => x !== track.id)]
        : ids.filter((x) => x !== track.id);
      await AsyncStorage.setItem(LIKED_KEY, JSON.stringify(nextIds));
    } catch {
      /* */
    }
  };

  const onDislike = async () => {
    if (!track || !token) {
      if (!token) router.push("/auth/login");
      return;
    }
    try {
      const res = await toggleMusicDislike(track.id, token);
      setLiked(false);
      setEng((prev) =>
        prev
          ? {
              ...prev,
              disliked: !!res.disliked,
              likeCount: res.likeCount ?? prev.likeCount,
              dislikeCount: res.dislikeCount ?? prev.dislikeCount,
              liked: false,
            }
          : prev,
      );
    } catch {
      /* */
    }
  };

  const openComments = async () => {
    if (!track) return;
    setShowComments(true);
    try {
      setComments(await fetchMusicComments(track.id));
    } catch {
      setComments([]);
    }
  };

  const onFollowArtist = async () => {
    if (!eng?.artistUserId) return;
    if (!token) {
      router.push("/auth/login");
      return;
    }
    try {
      await toggleArtistFollow(eng.artistUserId, !!eng.following, token);
      setEng((prev) =>
        prev
          ? {
              ...prev,
              following: !prev.following,
              followerCount: Math.max(0, prev.followerCount + (prev.following ? -1 : 1)),
            }
          : prev,
      );
    } catch (e) {
      Alert.alert(t("music_favorite"), e instanceof Error ? e.message : t("music_followFailed"));
    }
  };

  const sendMusicComment = async () => {
    if (!track || !token || !commentDraft.trim()) return;
    try {
      await postMusicComment(
        track.id,
        { content: commentDraft.trim(), timestampMs: Math.floor(state.positionMillis) },
        token,
      );
      setCommentDraft("");
      setComments(await fetchMusicComments(track.id));
      const next = await fetchMusicEngagement(track.id, token);
      setEng(next);
    } catch (e) {
      Alert.alert(t("music_comments"), e instanceof Error ? e.message : t("music_commentFailed"));
    }
  };

  const onShare = async () => {
    if (!track) return;
    try {
      await Share.share({
        message: `${track.title} — ${track.artist}\nhttps://flexamarket.com/api/og/music/${track.id}`,
      });
    } catch {
      /* */
    }
  };

  const onDownload = async () => {
    if (!track) return;
    // Entitlement-gated: free / owned tracks only — never fake a paid download.
    const price = Number((track as any)?.price_usd ?? (track as any)?.price ?? 0);
    const sale = !!(track as any)?.is_for_sale || price > 0;
    const owned = !!(track as any)?.owned || !!(track as any)?.purchased;
    if (sale && !owned) {
      setShowMore(false);
      Alert.alert(
        t("music_download") || "Download",
        t("music_downloadNeedPurchase"),
      );
      return;
    }
    setShowMore(false);
    try {
      const uri =
        (await fetchMusicStreamUrl(track.id, { token }).catch(() => null)) ||
        absoluteMusicUrl(track.audio_url);
      if (!uri) throw new Error(t("music_downloadUnavailable"));
      const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
      if (!dir) throw new Error(t("music_downloadFailed"));
      const safe = String(track.title || track.id).replace(/[^a-z0-9-_]+/gi, "_").slice(0, 48);
      const dest = `${dir}flexa-music-${track.id}-${safe}.mp3`;
      await FileSystem.downloadAsync(
        uri,
        dest,
        token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
      );
      Alert.alert(
        t("music_download") || "Download",
        t("music_downloadSaved"),
      );
    } catch (e) {
      Alert.alert(
        t("music_download") || "Download",
        e instanceof Error ? e.message : t("music_downloadFailed"),
      );
    }
  };

  if (!track) {
    return (
      <View style={[styles.root, styles.content, { paddingTop: insets.top + 24 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Minimize player")} testID="auto-now-playing-52318e71" onPress={minimize} hitSlop={12}>
          <Feather name="chevron-down" size={28} color={musicTheme.text} />
        </Pressable>
        <Text style={styles.empty}>{t("music_nothingPlaying")}</Text>
        <Pressable testID="auto-now-playing-e68b9804" style={styles.cta} onPress={() => router.replace("/(tabs)/music")}>
          <Text style={styles.ctaText}>{t("music_browse")}</Text>
        </Pressable>
      </View>
    );
  }

  const needsAuth = state.lastErrorCode === "MUSIC_STREAM_AUTH_REQUIRED";
  const needsPurchase = state.lastErrorCode === "MUSIC_STREAM_PURCHASE_REQUIRED";

  return (
    <View style={styles.root} testID="music-now-playing">
      {cover ? (
        <Image
          source={{ uri: cover }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          blurRadius={48}
          recyclingKey={`np-bg-${track.id}`}
        />
      ) : null}
      <LinearGradient
        colors={["rgba(8,8,12,0.38)", "rgba(8,8,12,0.72)", "#0B0B0F"]}
        style={StyleSheet.absoluteFill}
      />

      <View style={[styles.content, { paddingTop: insets.top + 4 }]}>
      <View style={styles.topBar}>
        <Pressable testID="auto-now-playing-16e000d9" onPress={minimize} hitSlop={12} accessibilityLabel={t("music_minimize") || "Minimize"}>
          <Feather name="chevron-down" size={28} color={musicTheme.text} />
        </Pressable>
        <View style={styles.brandRow}>
          <View style={styles.brandBars}>
            <View style={[styles.bar, { backgroundColor: musicTheme.orange, height: 10 }]} />
            <View style={[styles.bar, { backgroundColor: musicTheme.orange, height: 14 }]} />
            <View style={[styles.bar, { backgroundColor: musicTheme.orange, height: 8 }]} />
            <View style={[styles.bar, { backgroundColor: musicTheme.orange, height: 12 }]} />
          </View>
          <Text style={styles.brand}>
            Flexa <Text style={{ color: musicTheme.orange }}>{tr("Music")}</Text>
          </Text>
        </View>
        <Pressable testID="auto-now-playing-94cbfa10" onPress={() => setShowMore(true)} hitSlop={12} accessibilityLabel={t("music_more") || "More"}>
          <Feather name="more-vertical" size={22} color={musicTheme.text} />
        </Pressable>
      </View>

      <View style={styles.artWrap}>
        <View style={styles.artShadow}>
          {cover ? (
            <Image
              testID="music-full-cover"
              source={{ uri: cover }}
              recyclingKey={cover}
              contentFit="cover"
              style={{ width: coverSize, height: coverSize, borderRadius: 16 }}
            />
          ) : (
            <View
              style={{
                width: coverSize,
                height: coverSize,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: musicTheme.card,
              }}
            >
              <Feather name="music" size={64} color={musicTheme.orange} />
            </View>
          )}
        </View>
      </View>

      <View style={styles.titleRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={2}>
            {track.title}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {track.artist}
          </Text>
        </View>
        <Pressable testID="auto-now-playing-18f1b67b" onPress={() => void onFavorite()} hitSlop={10} accessibilityLabel={t("music_favorite")}>
          <Feather name="heart" size={24} color={liked ? musicTheme.emerald : musicTheme.white} fill={liked ? musicTheme.emerald : "transparent"} />
        </Pressable>
      </View>

      {state.lastError ? (
        <View style={styles.errorBanner} testID="music-playback-error">
          <Text style={styles.errorText}>{state.lastError}</Text>
          <View style={styles.errorActions}>
            {needsAuth ? (
              <Pressable
                style={styles.errorBtn}
                onPress={() => router.push("/auth/login" as any)}
                testID="music-signin-to-play"
              >
                <Text style={styles.errorBtnText}>{t("common_signIn") || "Sign in"}</Text>
              </Pressable>
            ) : null}
            {needsPurchase ? (
              <Pressable
                style={[styles.errorBtn, styles.errorBtnGhost]}
                onPress={() =>
                  Alert.alert(
                    t("music_purchase"),
                    t("music_purchaseUnavailable"),
                  )
                }
                testID="music-stream-unavailable-info"
              >
                <Text style={styles.errorBtnGhostText}>{t("music_purchase")}</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={[styles.errorBtn, styles.errorBtnGhost]}
              onPress={() => void togglePlayPause()}
              testID="music-retry-play"
            >
              <Text style={styles.errorBtnGhostText}>{t("common_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.engRow} testID="music-engagement-stats">
        <Text style={styles.engText}>
          {formatCompactCount(eng?.playCount ?? (track as any)?.play_count ?? 0)} {tr("Plays")}
        </Text>
        <Text style={styles.engDot}>·</Text>
        <Text style={styles.engText}>{formatCompactCount(eng?.likeCount ?? 0)} {tr("Likes")}</Text>
        <Text style={styles.engDot}>·</Text>
        <Pressable onPress={() => void onDislike()} hitSlop={6}>
          <Text style={styles.engText}>{formatCompactCount(eng?.dislikeCount ?? 0)} {tr("Dislikes")}</Text>
        </Pressable>
        <Text style={styles.engDot}>·</Text>
        <Pressable onPress={() => void openComments()} hitSlop={6} testID="music-comments-open">
          <Text style={styles.engText}>{formatCompactCount(eng?.commentCount ?? 0)} {tr("Comments")}</Text>
        </Pressable>
      </View>

      {eng?.artistUserId ? (
        <View style={styles.followRow} testID="music-follow-artist">
          <Text style={styles.engText}>
            {formatCompactCount(eng.followerCount)} followers
          </Text>
          <Pressable
            onPress={() => void onFollowArtist()}
            style={[styles.followBtn, eng.following ? styles.followBtnActive : null]}
            testID="music-follow-btn"
          >
            <Text style={styles.followBtnText}>{eng.following ? tr("Following") : tr("Follow Artist")}</Text>
          </Pressable>
        </View>
      ) : null}

      <View
        style={styles.scrubber}
        onLayout={(e) => {
          scrubWidth.current = e.nativeEvent.layout.width || 1;
        }}
      >
        <Pressable testID="auto-now-playing-5dbf4eb7"
          onPress={(e) => {
            const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / scrubWidth.current));
            void seek(ratio * (state.durationMillis || 0));
          }}
          accessibilityLabel={t("music_seek") || "Seek"}
        >
          <View style={styles.scrubTrack}>
            <View style={[styles.scrubFill, { width: `${progress * 100}%` }]} />
            <View style={[styles.scrubKnob, { left: `${progress * 100}%` }]} />
          </View>
        </Pressable>
        <View style={styles.scrubLabels}>
          <Text style={styles.time}>{fmt(state.positionMillis)}</Text>
          <Text style={styles.time}>{fmt(state.durationMillis)}</Text>
        </View>
      </View>

      <View style={styles.controls}>
        <Pressable testID="auto-now-playing-28f20917" onPress={() => setShuffle(!state.shuffle)} accessibilityLabel={t("music_shuffle")}>
          <Feather name="shuffle" size={22} color={state.shuffle ? musicTheme.emerald : musicTheme.muted} />
        </Pressable>
        <Pressable
          testID="auto-now-playing-6e520a2f"
          onPress={() => void previous()}
          disabled={state.loading}
          style={state.loading ? { opacity: 0.4 } : undefined}
          accessibilityLabel={t("music_previous") || "Previous"}
        >
          <Feather name="skip-back" size={32} color={musicTheme.white} />
        </Pressable>
        <Pressable
          testID="auto-now-playing-fa9c6588"
          style={[styles.bigPlay, state.loading ? { opacity: 0.7 } : null]}
          onPress={() => void togglePlayPause()}
          accessibilityLabel={
            state.isPlaying || state.interrupted
              ? t("music_pause") || "Pause"
              : t("music_play")
          }
        >
          {state.loading ? (
            <ActivityIndicator color={musicTheme.white} />
          ) : (
            <Feather
              name={state.isPlaying || state.interrupted ? "pause" : "play"}
              size={30}
              color={musicTheme.white}
            />
          )}
        </Pressable>
        <Pressable
          testID="auto-now-playing-b5bd1b82"
          onPress={() => void next()}
          disabled={state.loading}
          style={state.loading ? { opacity: 0.4 } : undefined}
          accessibilityLabel={t("music_next") || "Next"}
        >
          <Feather name="skip-forward" size={32} color={musicTheme.white} />
        </Pressable>
        <Pressable testID="auto-now-playing-faf53b46" onPress={cycleRepeat} accessibilityLabel={t("music_repeat")}>
          <Feather name="repeat" size={22} color={state.repeat !== "off" ? musicTheme.emerald : musicTheme.muted} />
        </Pressable>
      </View>

      <View style={[styles.secondary, { paddingBottom: insets.bottom + 8 }]}>
        <Pressable testID="auto-now-playing-a864a843" style={styles.secBtn} onPress={() => setShowLyrics(true)}>
          <Feather name="message-square" size={20} color={musicTheme.muted} />
          <Text style={styles.secLabel}>{t("music_lyrics") || "Lyrics"}</Text>
        </Pressable>
        <Pressable testID="auto-now-playing-2cf0df5d" style={styles.secBtn} onPress={() => setShowQueue(true)}>
          <Feather name="list" size={20} color={musicTheme.muted} />
          <Text style={styles.secLabel}>{t("music_upNext") || "Up next"}</Text>
        </Pressable>
        <Pressable testID="auto-now-playing-e80c9eb0" style={styles.secBtn} onPress={onDownload}>
          <Feather name="download" size={20} color={musicTheme.muted} />
          <Text style={styles.secLabel}>{t("music_download") || "Download"}</Text>
        </Pressable>
        <Pressable testID="auto-now-playing-992ba559" style={styles.secBtn} onPress={() => void onShare()}>
          <Feather name="share-2" size={20} color={musicTheme.muted} />
          <Text style={styles.secLabel}>{t("music_share") || "Share"}</Text>
        </Pressable>
      </View>
      </View>

      <Modal visible={showQueue} animationType="slide" transparent onRequestClose={() => setShowQueue(false)}>
        <View style={styles.sheet}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t("music_queue") || "Queue"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-now-playing-da27ab6c" onPress={() => setShowQueue(false)}>
                <Feather name="x" size={22} color={musicTheme.text} />
              </Pressable>
            </View>
            <ScrollView>
              {state.queue.map((tr, i) => (
                <TrackListRow
                  key={`${tr.id}-${i}`}
                  track={tr}
                  right={
                    i === state.index ? (
                      <Feather name="volume-2" size={18} color={musicTheme.emerald} />
                    ) : undefined
                  }
                  onPress={async () => {
                    const { setQueue: sq } = await import("@/lib/musicPlayer");
                    await sq(state.queue, i);
                    setShowQueue(false);
                  }}
                />
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={showLyrics} animationType="slide" transparent onRequestClose={() => setShowLyrics(false)}>
        <View style={styles.sheet}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t("music_lyrics") || "Lyrics"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-now-playing-44f8d457" onPress={() => setShowLyrics(false)}>
                <Feather name="x" size={22} color={musicTheme.text} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text style={styles.lyricsBody}>
                {lyrics || t("music_noLyrics") || "No lyrics available for this track"}
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={showMore} animationType="fade" transparent onRequestClose={() => setShowMore(false)}>
        <Pressable testID="auto-now-playing-f22859e3" style={styles.moreBackdrop} onPress={() => setShowMore(false)}>
          <View style={styles.moreCard}>
            <Pressable testID="auto-now-playing-b7a5bfb1"
              style={styles.moreRow}
              onPress={() => {
                setShowMore(false);
                minimize();
              }}
            >
              <Feather name="chevron-down" size={18} color={musicTheme.text} />
              <Text style={styles.moreText}>{t("music_minimize") || "Minimize"}</Text>
            </Pressable>
            <Pressable testID="auto-now-playing-1db047c1"
              style={styles.moreRow}
              onPress={() => {
                setShowMore(false);
                void stopPlayer();
                if (router.canGoBack()) router.back();
                else router.replace("/(tabs)/music");
              }}
            >
              <Feather name="x-circle" size={18} color={musicTheme.danger} />
              <Text style={[styles.moreText, { color: musicTheme.danger }]}>
                {t("music_closeStop") || "Close & stop"}
              </Text>
            </Pressable>
            <Pressable
              testID="music-sleep-timer"
              style={styles.moreRow}
              onPress={() => {
                setShowMore(false);
                const ends = getMusicSleepEndsAt();
                Alert.alert(
                  t("music_sleepTimer") || "Sleep timer",
                  ends
                    ? tr("Ends in ~{0} min", Math.max(1, Math.round((ends - Date.now()) / 60000)))
                    : undefined,
                  [
                    {
                      text: t("music_sleepOff") || "Off",
                      onPress: () => setMusicSleepTimer(null),
                    },
                    {
                      text: t("music_sleep15") || "15 min",
                      onPress: () => setMusicSleepTimer(15 * 60_000),
                    },
                    {
                      text: t("music_sleep30") || "30 min",
                      onPress: () => setMusicSleepTimer(30 * 60_000),
                    },
                    {
                      text: t("music_sleep45") || "45 min",
                      onPress: () => setMusicSleepTimer(45 * 60_000),
                    },
                    {
                      text: t("music_sleep60") || "60 min",
                      onPress: () => setMusicSleepTimer(60 * 60_000),
                    },
                    { text: t("common_cancel") || "Cancel", style: "cancel" },
                  ],
                );
              }}
            >
              <Feather name="moon" size={18} color={musicTheme.text} />
              <Text style={styles.moreText}>{t("music_sleepTimer") || "Sleep timer"}</Text>
            </Pressable>
            {token && track ? (
              <Pressable
                testID="music-add-to-playlist"
                style={styles.moreRow}
                onPress={() => {
                  setShowMore(false);
                  setShowAddPlaylist(true);
                  void fetchMyPlaylists({ token })
                    .then(setMyPlaylists)
                    .catch(() => setMyPlaylists([]));
                }}
              >
                <Feather name="plus-circle" size={18} color={musicTheme.text} />
                <Text style={styles.moreText}>{t("music_addToPlaylist") || "Add to playlist"}</Text>
              </Pressable>
            ) : null}
            {token && track ? (
              <Pressable
                testID="music-report-track"
                style={styles.moreRow}
                onPress={() => {
                  setShowMore(false);
                  Alert.alert(
                    t("music_reportTrack"),
                    t("music_reportChoose"),
                    [
                      t("music_reportReasonCopyright"),
                      t("music_reportReasonUnauthorized"),
                      t("music_reportReasonInappropriate"),
                      t("music_reportReasonSpam"),
                      t("music_reportReasonMisleading"),
                      t("music_reportReasonOther"),
                    ].map((reason) => ({
                      text: reason,
                      onPress: () => {
                        void reportContent(
                          { targetType: "music_track", targetId: track.id, reason },
                          token,
                        )
                          .then(() =>
                            Alert.alert(t("music_report"), t("music_reportThanks")),
                          )
                          .catch((e) =>
                            Alert.alert(
                              t("music_report"),
                              e instanceof Error ? e.message : t("music_reportFailed"),
                            ),
                          );
                      },
                    })).concat([{ text: t("common_cancel"), style: "cancel" } as any]),
                  );
                }}
              >
                <Feather name="flag" size={18} color={musicTheme.danger} />
                <Text style={[styles.moreText, { color: musicTheme.danger }]}>
                  {t("music_reportTrack")}
                </Text>
              </Pressable>
            ) : null}
            {(() => {
              const artistId = Number(track?.artist_user_id ?? eng?.artistUserId ?? 0);
              if (!token || !artistId || Number(user?.id) === artistId) return null;
              return (
                <Pressable
                  testID="music-block-artist"
                  style={styles.moreRow}
                  onPress={() => {
                    setShowMore(false);
                    Alert.alert(
                      t("music_blockArtist") || "Block artist",
                      t("music_blockArtistBody") ||
                        "You will no longer see this artist’s tracks or messages. Continue?",
                      [
                        { text: t("common_cancel") || "Cancel", style: "cancel" },
                        {
                          text: t("music_block") || "Block",
                          style: "destructive",
                          onPress: () =>
                            void blockUser(artistId, token)
                              .then(() =>
                                Alert.alert(
                                  t("music_blockedTitle") || "Blocked",
                                  t("music_blockedBody") || "Artist blocked.",
                                ),
                              )
                              .catch((e: unknown) =>
                                Alert.alert(
                                  t("music_blockFailed") || "Block failed",
                                  e instanceof Error ? e.message : tr("Try again"),
                                ),
                              ),
                        },
                      ],
                    );
                  }}
                >
                  <Feather name="slash" size={18} color={musicTheme.danger} />
                  <Text style={[styles.moreText, { color: musicTheme.danger }]}>
                    {t("music_blockArtist") || "Block artist"}
                  </Text>
                </Pressable>
              );
            })()}
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={showAddPlaylist}
        animationType="slide"
        transparent
        onRequestClose={() => setShowAddPlaylist(false)}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetCard}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t("music_addToPlaylist") || "Add to playlist"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={() => setShowAddPlaylist(false)} hitSlop={8}>
                <Feather name="x" size={22} color={musicTheme.text} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 360 }}>
              {myPlaylists.length === 0 ? (
                <Text style={[styles.empty, { marginTop: 16 }]}>
                  {t("music_playlistEmpty") || "No playlists yet."}
                </Text>
              ) : (
                myPlaylists.map((pl) => (
                  <Pressable
                    key={pl.id}
                    style={styles.moreRow}
                    testID={`music-add-pl-${pl.id}`}
                    onPress={() => {
                      if (!token || !track) return;
                      void addTrackToMyPlaylist(pl.id, track.id, { token })
                        .then(() => {
                          setShowAddPlaylist(false);
                          Alert.alert(
                            t("music_addToPlaylist") || "Add to playlist",
                            t("music_addedToPlaylist") || "Added to playlist",
                          );
                        })
                        .catch((e) =>
                          Alert.alert(
                            tr("Playlist"),
                            e instanceof Error ? e.message : tr("Failed"),
                          ),
                        );
                    }}
                  >
                    <Feather name="list" size={18} color={musicTheme.emerald} />
                    <Text style={styles.moreText}>{pl.title}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={showComments} animationType="slide" transparent onRequestClose={() => setShowComments(false)}>
        <KeyboardAvoidingView
          style={styles.sheet}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={insets.bottom}
        >
          <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t("music_comments")}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={() => setShowComments(false)} hitSlop={8}>
                <Feather name="x" size={22} color={musicTheme.text} />
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
              {comments.length === 0 ? (
                <Text style={[styles.empty, { marginTop: 16 }]}>{t("music_noComments")}</Text>
              ) : (
                comments.map((c) => (
                  <View key={c.id} style={{ paddingHorizontal: 16, paddingVertical: 10 }}>
                    <Text style={{ color: musicTheme.text, fontWeight: "700" }}>{c.user_name}</Text>
                    {typeof c.timestamp_ms === "number" ? (
                      <Pressable
                        onPress={() => {
                          void seek(c.timestamp_ms);
                        }}
                        testID={`music-comment-seek-${c.id}`}
                      >
                        <Text style={{ color: musicTheme.emerald, fontWeight: "700", marginTop: 2 }}>
                          {fmt(c.timestamp_ms)}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Text style={{ color: musicTheme.muted, marginTop: 4 }}>{c.content}</Text>
                    <View style={{ flexDirection: "row", gap: 12, marginTop: 6 }}>
                      <Text style={{ color: musicTheme.muted, fontSize: 12 }}>
                        {t("music_likesDislikes")
                          .replace("{likes}", String(c.like_count || 0))
                          .replace("{dislikes}", String(c.dislike_count || 0))}
                      </Text>
                      {token ? (
                        <Pressable
                          testID={`music-comment-report-${c.id}`}
                          onPress={() =>
                            void reportContent(
                              {
                                targetType: "music_comment",
                                targetId: c.id,
                                reason: t("music_reportCommentReason"),
                              },
                              token,
                            )
                              .then(() => Alert.alert(t("music_report"), t("music_reportThanks")))
                              .catch((e) =>
                                Alert.alert(
                                  t("music_report"),
                                  e instanceof Error ? e.message : t("music_reportFailed"),
                                ),
                              )
                          }
                        >
                          <Text style={{ color: musicTheme.danger, fontSize: 12, fontWeight: "600" }}>
                            {t("music_report")}
                          </Text>
                        </Pressable>
                      ) : null}
                      {token && c.user_id && Number(user?.id) !== Number(c.user_id) ? (
                        <Pressable
                          testID={`music-comment-block-${c.id}`}
                          onPress={() =>
                            Alert.alert(
                              t("music_block") || "Block",
                              t("music_blockCommentUserBody") ||
                                "You will no longer see this user’s comments or messages. Continue?",
                              [
                                { text: t("common_cancel") || "Cancel", style: "cancel" },
                                {
                                  text: t("music_block") || "Block",
                                  style: "destructive",
                                  onPress: () =>
                                    void blockUser(Number(c.user_id), token)
                                      .then(() =>
                                        Alert.alert(
                                          t("music_blockedTitle") || "Blocked",
                                          t("music_blockedBody") || "User blocked.",
                                        ),
                                      )
                                      .catch((e: unknown) =>
                                        Alert.alert(
                                          t("music_blockFailed") || "Block failed",
                                          e instanceof Error ? e.message : tr("Try again"),
                                        ),
                                      ),
                                },
                              ],
                            )
                          }
                        >
                          <Text style={{ color: musicTheme.danger, fontSize: 12, fontWeight: "600" }}>
                            {t("music_block") || "Block"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                    {(c.replies || []).map((r: any) => (
                      <View key={r.id} style={{ marginLeft: 12, marginTop: 8, borderLeftWidth: 2, borderLeftColor: "rgba(255,255,255,0.12)", paddingLeft: 10 }}>
                        <Text style={{ color: musicTheme.text, fontWeight: "700" }}>{r.user_name}</Text>
                        <Text style={{ color: musicTheme.muted, marginTop: 2 }}>{r.content}</Text>
                      </View>
                    ))}
                  </View>
                ))
              )}
            </ScrollView>
            <View style={{ flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 8 }}>
              <TextInput
                style={{
                  flex: 1,
                  backgroundColor: "rgba(255,255,255,0.08)",
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  color: musicTheme.white,
                }}
                placeholder={t("music_commentPlaceholder")}
                placeholderTextColor={musicTheme.muted}
                value={commentDraft}
                onChangeText={setCommentDraft}
              />
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Send")}
                onPress={() => void sendMusicComment()}
                style={{
                  backgroundColor: musicTheme.emerald,
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  justifyContent: "center",
                }}
              >
                <Feather name="send" size={18} color="#FFF" />
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0B0B0F" },
  content: { flex: 1, paddingHorizontal: 22 },
  engRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
    marginBottom: 2,
  },
  engText: { color: "rgba(255,255,255,0.68)", fontSize: 12, fontWeight: "700" },
  engDot: { color: "rgba(255,255,255,0.3)", fontSize: 12 },
  followRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    marginTop: 4,
  },
  followBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: musicTheme.emerald,
    minHeight: 36,
    justifyContent: "center",
  },
  followBtnActive: { backgroundColor: "rgba(255,121,0,0.2)" },
  followBtnText: { color: musicTheme.orange, fontWeight: "800", fontSize: 12 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  brandBars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 16 },
  bar: { width: 3, borderRadius: 1 },
  brand: { color: musicTheme.white, fontWeight: "800", fontSize: 15, letterSpacing: 0.2 },
  artWrap: { alignItems: "center", marginTop: 4, marginBottom: 18 },
  artShadow: {
    borderRadius: 16,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 },
  title: { color: musicTheme.white, fontSize: 26, fontWeight: "800", letterSpacing: -0.3 },
  artist: { color: "rgba(255,255,255,0.7)", marginTop: 5, fontSize: 15, fontWeight: "600" },
  errorBanner: {
    backgroundColor: "rgba(239,68,68,0.16)",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(239,68,68,0.35)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  errorText: { color: "#FECACA", fontSize: 13, fontWeight: "700", lineHeight: 18 },
  errorActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  errorBtn: {
    backgroundColor: musicTheme.emerald,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  errorBtnText: { color: "#FFF", fontWeight: "800", fontSize: 12 },
  errorBtnGhost: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
  },
  errorBtnGhostText: { color: musicTheme.white, fontWeight: "800", fontSize: 12 },
  scrubber: { marginBottom: 8, marginTop: 6 },
  scrubTrack: {
    height: 5,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 3,
    overflow: "visible",
    justifyContent: "center",
  },
  scrubFill: { height: 5, backgroundColor: musicTheme.emerald, borderRadius: 3 },
  scrubKnob: {
    position: "absolute",
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: musicTheme.white,
    marginLeft: -8,
    top: -5.5,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  scrubLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  time: { color: "rgba(255,255,255,0.55)", fontSize: 12, fontVariant: ["tabular-nums"] },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    marginVertical: 16,
  },
  bigPlay: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: musicTheme.emerald,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: musicTheme.emerald,
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  secondary: {
    marginTop: "auto",
    flexDirection: "row",
    justifyContent: "space-around",
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  secBtn: { alignItems: "center", gap: 6, minWidth: 72 },
  secLabel: { color: musicTheme.muted, fontSize: 11, fontWeight: "600" },
  empty: { color: musicTheme.muted, marginTop: 40, textAlign: "center" },
  cta: {
    marginTop: 20,
    alignSelf: "center",
    backgroundColor: musicTheme.emerald,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 999,
  },
  ctaText: { color: musicTheme.white, fontWeight: "800" },
  sheet: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheetCard: {
    maxHeight: "70%",
    backgroundColor: musicTheme.secondary,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 12,
  },
  sheetHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  sheetTitle: { color: musicTheme.text, fontWeight: "800", fontSize: 16 },
  lyricsBody: { color: musicTheme.muted, fontSize: 15, lineHeight: 24 },
  moreBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-start", paddingTop: 72, paddingHorizontal: 16 },
  moreCard: {
    alignSelf: "flex-end",
    backgroundColor: musicTheme.secondary,
    borderRadius: 14,
    paddingVertical: 6,
    minWidth: 200,
  },
  moreRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  moreText: { color: musicTheme.text, fontWeight: "700", fontSize: 14 },
});
