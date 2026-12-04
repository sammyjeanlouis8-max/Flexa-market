/**
 * Global music chrome — MINI / FLOATING / EDGE_HIDDEN.
 * Shares the single expo-av engine in musicPlayer.ts (never a second sound).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { usePathname, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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

const EDGE_HANDLE_W = 36;
const FLOAT_W = 280;
const FLOAT_H = 64;
const MINI_H = 64;

function isMusicModulePath(pathname: string) {
  return (
    pathname === "/music" ||
    pathname.startsWith("/music/") ||
    pathname.includes("(tabs)/music") ||
    pathname.endsWith("/music")
  );
}

export function MusicMiniPlayer() {
  const { t } = useLanguage();
  const marketTabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<PlayerState>(getPlayerState());
  const { width: sw, height: sh } = Dimensions.get("window");

  const pan = useRef(new Animated.ValueXY({ x: state.floatX, y: state.floatY })).current;
  const dragOrigin = useRef({ x: state.floatX, y: state.floatY });

  useEffect(() => subscribeMusicPlayer(setState), []);

  useEffect(() => {
    if (state.uiMode === "floating" || state.uiMode === "edge_hidden") {
      pan.setValue({ x: state.floatX, y: state.floatY });
    }
  }, [state.uiMode, state.floatX, state.floatY, pan]);

  const inMusic = isMusicModulePath(pathname);
  const musicNav = MUSIC_TAB_BAR_CONTENT + (insets.bottom > 0 ? insets.bottom : 8);
  const miniBottom = (inMusic ? musicNav : marketTabBarHeight) + 6;

  const clampFloat = (x: number, y: number) => {
    const minX = 8;
    const maxX = sw - FLOAT_W - 8;
    const minY = insets.top + 8;
    const maxY = sh - FLOAT_H - Math.max(marketTabBarHeight, musicNav) - 8;
    return {
      x: Math.max(minX, Math.min(maxX, x)),
      y: Math.max(minY, Math.min(maxY, y)),
    };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => state.uiMode === "floating" || state.uiMode === "edge_hidden",
        onMoveShouldSetPanResponder: (_, g) =>
          (state.uiMode === "floating" || state.uiMode === "edge_hidden") &&
          (Math.abs(g.dx) > 4 || Math.abs(g.dy) > 4),
        onPanResponderGrant: () => {
          dragOrigin.current = { x: state.floatX, y: state.floatY };
        },
        onPanResponderMove: (_, g) => {
          if (state.uiMode === "edge_hidden") {
            // Pull inward from edge
            const inward = state.edgeSide === "right" ? -g.dx : g.dx;
            if (inward > 28) {
              const restored = clampFloat(
                state.edgeSide === "right" ? sw - FLOAT_W - 12 : 12,
                state.floatY,
              );
              setMusicUiMode("floating");
              setMusicFloatPosition(restored.x, restored.y, state.edgeSide);
              pan.setValue(restored);
            }
            return;
          }
          const next = clampFloat(dragOrigin.current.x + g.dx, dragOrigin.current.y + g.dy);
          pan.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          if (state.uiMode === "edge_hidden") return;
          let nx = dragOrigin.current.x + g.dx;
          let ny = dragOrigin.current.y + g.dy;
          const edgeZone = 28;
          if (nx < edgeZone) {
            // Snap to left edge-hidden
            const y = clampFloat(0, ny).y;
            setMusicFloatPosition(0, y, "left");
            setMusicUiMode("edge_hidden");
            Animated.spring(pan, { toValue: { x: -FLOAT_W + EDGE_HANDLE_W, y }, useNativeDriver: false }).start();
            return;
          }
          if (nx + FLOAT_W > sw - edgeZone) {
            const y = clampFloat(0, ny).y;
            setMusicFloatPosition(sw - EDGE_HANDLE_W, y, "right");
            setMusicUiMode("edge_hidden");
            Animated.spring(pan, {
              toValue: { x: sw - EDGE_HANDLE_W, y },
              useNativeDriver: false,
            }).start();
            return;
          }
          const clamped = clampFloat(nx, ny);
          setMusicFloatPosition(clamped.x, clamped.y);
          Animated.spring(pan, { toValue: clamped, useNativeDriver: false, bounciness: 6 }).start();
        },
      }),
    [state.uiMode, state.edgeSide, state.floatX, state.floatY, state.floatY, sw, sh, pan, marketTabBarHeight, musicNav, insets.top],
  );

  const track = state.track;
  if (!track) return null;
  // Full player owns the screen — hide chrome
  if (pathname.includes("/music/now-playing") || state.uiMode === "full") return null;

  const cover = absoluteMusicUrl(track.cover_url);
  const pct =
    state.durationMillis > 0 ? Math.min(1, state.positionMillis / state.durationMillis) : 0;

  if (state.adBreakActive) {
    return (
      <View style={[styles.miniWrap, { bottom: miniBottom, opacity: 0.55 }]} pointerEvents="none">
        <View style={styles.miniBar}>
          <Feather name="pause" size={18} color={musicTheme.muted} />
          <Text style={[styles.title, { flex: 1 }]}>{t("music_sponsoredBreak") || "Sponsored break"}</Text>
        </View>
      </View>
    );
  }

  // ── EDGE_HIDDEN ────────────────────────────────────────────────────────────
  if (state.uiMode === "edge_hidden") {
    const left = state.edgeSide === "left";
    return (
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.edgeHandle,
          {
            top: state.floatY,
            left: left ? 0 : undefined,
            right: left ? undefined : 0,
            borderTopLeftRadius: left ? 0 : 18,
            borderBottomLeftRadius: left ? 0 : 18,
            borderTopRightRadius: left ? 18 : 0,
            borderBottomRightRadius: left ? 18 : 0,
          },
        ]}
        testID="music-edge-handle"
      >
        <Pressable
          style={styles.edgeInner}
          onPress={() => {
            const restored = clampFloat(left ? 12 : sw - FLOAT_W - 12, state.floatY);
            setMusicFloatPosition(restored.x, restored.y, state.edgeSide);
            setMusicUiMode("floating");
          }}
          accessibilityRole="button"
          accessibilityLabel={t("music_restorePlayer") || "Restore player"}
        >
          <Feather name={left ? "chevron-right" : "chevron-left"} size={16} color={musicTheme.white} />
          <Feather name="music" size={14} color={musicTheme.white} />
        </Pressable>
      </Animated.View>
    );
  }

  // ── FLOATING ───────────────────────────────────────────────────────────────
  if (state.uiMode === "floating") {
    return (
      <Animated.View
        {...panResponder.panHandlers}
        style={[styles.floatCard, { left: pan.x, top: pan.y }]}
        testID="music-floating-player"
      >
        <Pressable
          style={styles.floatRow}
          onPress={() => {
            setMusicUiMode("full");
            router.push("/music/now-playing");
          }}
        >
          {cover ? (
            <Image source={{ uri: cover }} style={styles.floatArt} contentFit="cover" />
          ) : (
            <View style={[styles.floatArt, styles.artFb]}>
              <Feather name="music" size={16} color={musicTheme.muted} />
            </View>
          )}
          <View style={styles.meta}>
            <Text style={styles.title} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist}
            </Text>
          </View>
          <Pressable
            style={styles.playCircle}
            onPress={() => void togglePlayPause()}
            hitSlop={8}
            accessibilityLabel={state.isPlaying ? t("music_pause") || "Pause" : t("music_play") || "Play"}
          >
            <Feather name={state.isPlaying ? "pause" : "play"} size={16} color={musicTheme.white} />
          </Pressable>
          <Pressable
            onPress={() => {
              setMusicUiMode("full");
              router.push("/music/now-playing");
            }}
            hitSlop={8}
            accessibilityLabel={t("music_expand") || "Expand"}
          >
            <Feather name="maximize-2" size={16} color={musicTheme.muted} />
          </Pressable>
          <Pressable
            onPress={() => void stopPlayer()}
            hitSlop={8}
            accessibilityLabel={t("music_close") || "Close"}
          >
            <Feather name="x" size={18} color={musicTheme.muted} />
          </Pressable>
        </Pressable>
      </Animated.View>
    );
  }

  // ── MINI (bottom bar) ──────────────────────────────────────────────────────
  return (
    <View style={[styles.miniWrap, { bottom: miniBottom }]} testID="music-mini-player">
      <View style={[styles.progressTop, { width: `${pct * 100}%` }]} />
      <View style={styles.miniBar}>
        <Pressable
          style={styles.miniTap}
          onPress={() => {
            setMusicUiMode("full");
            router.push("/music/now-playing");
          }}
          accessibilityRole="button"
          accessibilityLabel={t("music_expand") || "Open full player"}
        >
          {cover ? (
            <Image source={{ uri: cover }} style={styles.art} contentFit="cover" />
          ) : (
            <View style={[styles.art, styles.artFb]}>
              <Feather name="music" size={18} color={musicTheme.muted} />
            </View>
          )}
          <View style={styles.meta}>
            <Text style={styles.title} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist}
            </Text>
          </View>
        </Pressable>
        <Pressable onPress={() => void previous()} hitSlop={8} accessibilityLabel={t("music_previous") || "Previous"}>
          <Feather name="skip-back" size={18} color={musicTheme.text} />
        </Pressable>
        <Pressable
          style={styles.playCircle}
          onPress={() => void togglePlayPause()}
          hitSlop={8}
          accessibilityLabel={state.isPlaying ? t("music_pause") || "Pause" : t("music_play") || "Play"}
        >
          <Feather name={state.isPlaying ? "pause" : "play"} size={16} color={musicTheme.white} />
        </Pressable>
        <Pressable onPress={() => void next()} hitSlop={8} accessibilityLabel={t("music_next") || "Next"}>
          <Feather name="skip-forward" size={18} color={musicTheme.text} />
        </Pressable>
        <Pressable
          onPress={() => {
            setMusicUiMode("full");
            router.push("/music/now-playing");
          }}
          hitSlop={8}
          accessibilityLabel={t("music_expand") || "Expand"}
        >
          <Feather name="chevron-up" size={20} color={musicTheme.muted} />
        </Pressable>
        <Pressable
          onPress={() => {
            const start = clampFloat(sw - FLOAT_W - 16, sh - FLOAT_H - marketTabBarHeight - 100);
            setMusicFloatPosition(start.x, start.y, "right");
            setMusicUiMode("floating");
          }}
          hitSlop={8}
          accessibilityLabel={t("music_minimize") || "Minimize"}
        >
          <Feather name="minus" size={18} color={musicTheme.muted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  miniWrap: {
    position: "absolute",
    left: 10,
    right: 10,
    zIndex: 50,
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
    minHeight: MINI_H,
  },
  progressTop: {
    position: "absolute",
    top: 0,
    left: 0,
    height: 2,
    backgroundColor: musicTheme.emerald,
    zIndex: 2,
  },
  miniBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: MINI_H,
  },
  miniTap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minWidth: 0 },
  art: { width: 44, height: 44, borderRadius: 8 },
  artFb: {
    backgroundColor: musicTheme.card,
    alignItems: "center",
    justifyContent: "center",
  },
  meta: { flex: 1, minWidth: 0 },
  title: { color: musicTheme.text, fontWeight: "800", fontSize: 13 },
  artist: { color: musicTheme.muted, fontSize: 11, marginTop: 1 },
  playCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: musicTheme.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  floatCard: {
    position: "absolute",
    left: 0,
    top: 0,
    width: FLOAT_W,
    zIndex: 60,
    borderRadius: 16,
    backgroundColor: "#0B3022",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
    elevation: 14,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  floatRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: FLOAT_H,
  },
  floatArt: { width: 40, height: 40, borderRadius: 8 },
  edgeHandle: {
    position: "absolute",
    width: EDGE_HANDLE_W,
    height: 56,
    backgroundColor: musicTheme.emerald,
    zIndex: 70,
    justifyContent: "center",
    alignItems: "center",
    elevation: 16,
  },
  edgeInner: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
  },
});
