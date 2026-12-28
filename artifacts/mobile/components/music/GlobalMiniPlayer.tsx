/**
 * Persistent mini player above bottom navigation.
 * Shares the singleton musicPlayer.ts engine (no second Audio.Sound).
 * Mounted at app root so Market / Wholesale / Restaurant / Beauty / Services /
 * Auto Parts / Messages / Account all keep chrome while audio continues.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { usePathname, useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Animated, Dimensions, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { useTabBarHeight } from "@/hooks/useTabContentInsets";
import { absoluteMusicUrl } from "@/lib/musicApi";
import {
  getPlayerState,
  next,
  previous,
  setMusicFloatPosition,
  setMusicUiMode,
  stopPlayer,
  subscribeMusicPlayer,
  togglePlayPause,
  type PlayerState,
} from "@/lib/musicPlayer";
import { MUSIC_TAB_BAR_CONTENT, musicTheme } from "@/lib/musicTheme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FLOATING_VINYL_SIZE } from "@/components/music/VinylDisc";

/** Reserved bottom-right pocket for home CalcAI FAB (`fab-calcai`) / checkout FABs. */
const FAB_CLEARANCE = 72;

function isMusicModulePath(pathname: string) {
  return (
    pathname === "/music" ||
    pathname.startsWith("/music/") ||
    pathname.includes("(tabs)/music") ||
    pathname.endsWith("/music")
  );
}

function isNowPlayingPath(pathname: string) {
  return pathname.includes("/music/now-playing");
}

/** Livrezon / driver ops need unobstructed Accept CTAs — hide market music chrome. */
function isDeliveryOpsPath(pathname: string) {
  return (
    pathname === "/delivery" ||
    pathname.startsWith("/delivery/") ||
    pathname.includes("/driver-job") ||
    pathname.includes("/driver-dashboard") ||
    pathname.includes("/driver/dashboard")
  );
}

function defaultFloatingPosition(tabBarHeight: number) {
  const { width: sw, height: sh } = Dimensions.get("window");
  const size = FLOATING_VINYL_SIZE;
  const x = Math.max(8, sw - size - 12 - FAB_CLEARANCE);
  const y = Math.max(80, sh - size - tabBarHeight - 16);
  return { x, y };
}

function EqBars({ active }: { active: boolean }) {
  const a = useRef(new Animated.Value(0.35)).current;
  const b = useRef(new Animated.Value(0.7)).current;
  const c = useRef(new Animated.Value(0.5)).current;

  useEffect(() => {
    if (!active) {
      a.setValue(0.25);
      b.setValue(0.25);
      c.setValue(0.25);
      return;
    }
    const loop = (v: Animated.Value, to: number, dur: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: to, duration: dur, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
          Animated.timing(v, { toValue: 0.3, duration: dur, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        ]),
      );
    const l1 = loop(a, 1, 320);
    const l2 = loop(b, 0.85, 260);
    const l3 = loop(c, 1, 380);
    l1.start();
    l2.start();
    l3.start();
    return () => {
      l1.stop();
      l2.stop();
      l3.stop();
    };
  }, [active, a, b, c]);

  const bar = (v: Animated.Value) => ({
    width: 2.5,
    borderRadius: 1,
    backgroundColor: musicTheme.orange,
    height: v.interpolate({ inputRange: [0, 1], outputRange: [4, 12] }),
  });

  return (
    <View style={styles.eq} accessibilityElementsHidden>
      <Animated.View style={bar(a)} />
      <Animated.View style={bar(b)} />
      <Animated.View style={bar(c)} />
    </View>
  );
}

export function GlobalMiniPlayer() {
  const { t } = useLanguage();
  const marketTabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<PlayerState>(getPlayerState());

  useEffect(() => subscribeMusicPlayer(setState), []);

  useEffect(() => {
    if (isNowPlayingPath(pathname)) return;
    if (!state.track) return;
    if (state.uiMode === "full") {
      setMusicUiMode("mini");
    }
  }, [pathname, state.track, state.uiMode]);

  const track = state.track;
  if (!track) return null;
  if (state.chromeSuppressed) return null;
  if (isNowPlayingPath(pathname) || state.uiMode === "full") return null;
  if (isDeliveryOpsPath(pathname)) return null;
  if (state.uiMode === "floating" || state.uiMode === "edge_hidden") return null;

  const inMusic = isMusicModulePath(pathname);
  const musicNav = MUSIC_TAB_BAR_CONTENT + (insets.bottom > 0 ? insets.bottom : 8);
  const miniBottom = (inMusic ? musicNav : marketTabBarHeight) + 6;
  const cover = absoluteMusicUrl(track.cover_url);
  const pct =
    state.durationMillis > 0
      ? Math.max(0, Math.min(1, state.positionMillis / state.durationMillis))
      : 0;
  const spinning = state.isPlaying && !state.loading;

  const openFull = () => {
    setMusicUiMode("full");
    router.push("/music/now-playing");
  };

  const onMinimize = () => {
    const pos = defaultFloatingPosition(inMusic ? musicNav : marketTabBarHeight);
    setMusicFloatPosition(pos.x, pos.y, "right");
    setMusicUiMode("floating");
  };

  const onClose = () => {
    void stopPlayer();
  };

  if (state.adBreakActive) {
    return (
      <View style={[styles.wrap, { bottom: miniBottom, opacity: 0.55 }]} pointerEvents="none">
        <View style={styles.bar}>
          <Feather name="pause" size={18} color={musicTheme.muted} />
          <Text style={[styles.title, { flex: 1 }]}>
            {t("music_sponsoredBreak") || "Sponsored break"}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { bottom: miniBottom }]} testID="music-mini-player">
      {cover ? (
        <Image
          pointerEvents="none"
          source={{ uri: cover }}
          recyclingKey={cover}
          blurRadius={32}
          contentFit="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(10,8,7,0.72)" }]} />
      <View style={styles.bar}>
        <View style={styles.artCluster}>
          <Pressable
            hitSlop={2}
            onPress={openFull}
            accessibilityRole="button"
            accessibilityLabel={t("music_expand") || "Open full player"}
            style={styles.control}
          >
            {cover ? (
              <Image
                source={{ uri: cover }}
                recyclingKey={`mini-${cover}`}
                style={styles.cover}
                contentFit="cover"
              />
            ) : (
              <Feather name="music" size={22} color={musicTheme.orange} />
            )}
          </Pressable>
          <Pressable
            onPress={onClose}
            testID="music-mini-close"
            accessibilityRole="button"
            accessibilityLabel={t("music_closePlayer") || "Close player"}
            style={styles.close}
            hitSlop={6}
          >
            <Feather name="x" size={14} color="#FFF" />
          </Pressable>
        </View>

        <Pressable
          testID="auto-globalminiplayer-cbd7812a"
          style={styles.tap}
          onPress={openFull}
          accessibilityRole="button"
          accessibilityLabel={t("music_expand") || "Open full player"}
        >
          <View style={styles.meta}>
            <Text style={styles.title} numberOfLines={1}>
              {track.title}
            </Text>
            <View style={styles.artistRow}>
              {spinning ? <EqBars active /> : null}
              <Text style={styles.artist} numberOfLines={1}>
                {track.artist || "Flexa Music"}
              </Text>
            </View>
          </View>
        </Pressable>

        <Pressable
          hitSlop={2}
          onPress={() => void previous()}
          accessibilityRole="button"
          testID="music-mini-prev"
          disabled={state.loading}
          style={[styles.control, state.loading && { opacity: 0.4 }]}
          accessibilityLabel={t("music_previous") || "Previous"}
        >
          <Feather name="skip-back" size={18} color={musicTheme.text} />
        </Pressable>
        <Pressable
          hitSlop={2}
          style={[styles.play, state.loading ? { opacity: 0.7 } : null]}
          onPress={() => void togglePlayPause()}
          accessibilityRole="button"
          testID="music-mini-play"
          accessibilityLabel={
            state.isPlaying || state.interrupted
              ? t("music_pause") || "Pause"
              : t("music_play") || "Play"
          }
        >
          <Feather
            name={
              state.loading
                ? "loader"
                : state.isPlaying || state.interrupted
                  ? "pause"
                  : "play"
            }
            size={16}
            color="#FFFFFF"
          />
        </Pressable>
        <Pressable
          hitSlop={2}
          onPress={() => void next()}
          accessibilityRole="button"
          testID="music-mini-next"
          disabled={state.loading}
          style={[styles.control, state.loading && { opacity: 0.4 }]}
          accessibilityLabel={t("music_next") || "Next"}
        >
          <Feather name="skip-forward" size={18} color={musicTheme.text} />
        </Pressable>
        <Pressable
          hitSlop={2}
          onPress={onMinimize}
          style={styles.control}
          accessibilityRole="button"
          testID="music-mini-minimize"
          accessibilityLabel={t("music_minimize") || "Minimize"}
        >
          <View style={styles.down}>
            <Feather name="chevron-down" size={22} color="#FFF" />
          </View>
        </Pressable>
      </View>
      <View style={styles.rail} pointerEvents="none">
        <View style={[styles.fill, { width: `${pct * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 10,
    right: 10,
    zIndex: 80,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#231A12",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    minHeight: 64,
  },
  rail: {
    position: "absolute",
    bottom: 4,
    left: 12,
    right: 12,
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.28)",
  },
  fill: { height: 3, backgroundColor: musicTheme.orange },
  control: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  artCluster: { width: 48, height: 44, alignItems: "center", justifyContent: "center" },
  cover: { width: 40, height: 40, borderRadius: 8 },
  down: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#15110F",
    alignItems: "center",
    justifyContent: "center",
  },
  close: {
    position: "absolute",
    top: -4,
    right: -2,
    backgroundColor: "#101012",
    borderRadius: 10,
    padding: 3,
    zIndex: 2,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 0,
    paddingHorizontal: 5,
    paddingVertical: 10,
    minHeight: 64,
  },
  tap: {
    flex: 1,
    paddingLeft: 5,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  meta: { flex: 1, minWidth: 0 },
  title: { color: musicTheme.text, fontWeight: "700", fontSize: 13 },
  artistRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  artist: { color: musicTheme.muted, fontSize: 11, flexShrink: 1 },
  eq: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 12 },
  play: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: musicTheme.orange,
    alignItems: "center",
    justifyContent: "center",
  },
});
