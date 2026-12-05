/**
 * Persistent mini player above bottom navigation.
 * Shares the singleton musicPlayer.ts engine (no second Audio.Sound).
 * Mounted at app root so Market / Wholesale / Restaurant / Beauty / Services /
 * Auto Parts / Messages / Account all keep chrome while audio continues.
 */
import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { Dimensions, Pressable, StyleSheet, Text, View } from "react-native";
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
import { FLOATING_VINYL_SIZE, VinylDisc } from "@/components/music/VinylDisc";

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

function defaultFloatingPosition(tabBarHeight: number) {
  const { width: sw, height: sh } = Dimensions.get("window");
  const size = FLOATING_VINYL_SIZE;
  const x = Math.max(8, sw - size - 12 - FAB_CLEARANCE);
  const y = Math.max(80, sh - size - tabBarHeight - 16);
  return { x, y };
}

export function GlobalMiniPlayer() {
  const { t } = useLanguage();
  const marketTabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<PlayerState>(getPlayerState());

  useEffect(() => subscribeMusicPlayer(setState), []);

  // Mirror web GlobalMusicPlayer: leaving full/now-playing restores mini chrome
  // without stopping playback (fixes controls vanishing after leaving Music).
  // Do not override an intentional floating / edge-minimized session.
  useEffect(() => {
    if (isNowPlayingPath(pathname)) return;
    if (!state.track) return;
    if (state.uiMode === "full") {
      setMusicUiMode("mini");
    }
  }, [pathname, state.track, state.uiMode]);

  const track = state.track;
  if (!track) return null;
  // Comments / rating / other modals must not fight elevation with the mini bar.
  if (state.chromeSuppressed) return null;
  // Full player owns the screen; floating vinyl is owned by MusicMiniPlayer.
  if (isNowPlayingPath(pathname) || state.uiMode === "full") return null;
  if (state.uiMode === "floating" || state.uiMode === "edge_hidden") return null;

  const inMusic = isMusicModulePath(pathname);
  const musicNav = MUSIC_TAB_BAR_CONTENT + (insets.bottom > 0 ? insets.bottom : 8);
  const miniBottom = (inMusic ? musicNav : marketTabBarHeight) + 6;
  const cover = absoluteMusicUrl(track.cover_url);
  const pct =
    state.durationMillis > 0 ? Math.min(1, state.positionMillis / state.durationMillis) : 0;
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
      <View style={[styles.progressTop, { width: `${pct * 100}%` }]} />
      <View style={styles.bar}>
        <Pressable
          testID="auto-globalminiplayer-cbd7812a"
          style={styles.tap}
          onPress={openFull}
          accessibilityRole="button"
          accessibilityLabel={t("music_expand") || "Open full player"}
        >
          <VinylDisc
            uri={cover}
            size={44}
            spinning={spinning}
            visible
            testID="music-mini-vinyl"
          />
          <View style={styles.meta}>
            <Text style={styles.title} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist || "Flexa Music"}
            </Text>
          </View>
        </Pressable>
        <Pressable
          onPress={() => void previous()}
          hitSlop={8}
          testID="music-mini-prev"
          disabled={state.loading}
          style={state.loading ? { opacity: 0.4 } : undefined}
          accessibilityLabel={t("music_previous") || "Previous"}
        >
          <Feather name="skip-back" size={18} color={musicTheme.text} />
        </Pressable>
        <Pressable
          style={[styles.play, state.loading ? { opacity: 0.7 } : null]}
          onPress={() => void togglePlayPause()}
          hitSlop={8}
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
          onPress={() => void next()}
          hitSlop={8}
          testID="music-mini-next"
          disabled={state.loading}
          style={state.loading ? { opacity: 0.4 } : undefined}
          accessibilityLabel={t("music_next") || "Next"}
        >
          <Feather name="skip-forward" size={18} color={musicTheme.text} />
        </Pressable>
        <Pressable
          testID="auto-globalminiplayer-a38e1d23"
          onPress={openFull}
          hitSlop={8}
          accessibilityLabel={t("music_expand") || "Expand"}
        >
          <Feather name="chevron-up" size={20} color={musicTheme.muted} />
        </Pressable>
        <Pressable
          onPress={onMinimize}
          hitSlop={8}
          testID="music-mini-minimize"
          accessibilityLabel={t("music_minimize") || "Minimize"}
        >
          <Feather name="minus" size={20} color={musicTheme.emerald} />
        </Pressable>
        <Pressable
          onPress={onClose}
          hitSlop={8}
          testID="music-mini-close"
          accessibilityLabel={t("music_closePlayer") || "Close player"}
        >
          <Feather name="x" size={18} color={musicTheme.muted} />
        </Pressable>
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
    backgroundColor: "#0B3022",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    elevation: 10,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    minHeight: 64,
  },
  progressTop: {
    position: "absolute",
    top: 0,
    left: 0,
    height: 2,
    backgroundColor: musicTheme.emerald,
    zIndex: 2,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 10,
    minHeight: 64,
  },
  tap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  meta: { flex: 1, minWidth: 0 },
  title: { color: musicTheme.text, fontWeight: "700", fontSize: 13 },
  artist: { color: musicTheme.muted, fontSize: 11, marginTop: 1 },
  play: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: musicTheme.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
});
