/**
 * Floating vinyl chrome — FLOATING / EDGE_HIDDEN.
 * Shares the single expo-av engine in musicPlayer.ts (never a second sound).
 * Mini bar is owned by GlobalMiniPlayer.
 */
import { Feather } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Keyboard,
  PanResponder,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "@/context/LanguageContext";
import { useTabBarHeight } from "@/hooks/useTabContentInsets";
import { absoluteMusicUrl } from "@/lib/musicApi";
import {
  getPlayerState,
  setMusicFloatPosition,
  setMusicUiMode,
  subscribeMusicPlayer,
  type PlayerState,
} from "@/lib/musicPlayer";
import { MUSIC_TAB_BAR_CONTENT, musicTheme } from "@/lib/musicTheme";
import { FLOATING_VINYL_SIZE, VinylDisc } from "@/components/music/VinylDisc";

const FLOAT = FLOATING_VINYL_SIZE;
/** Keep clear of home CalcAI FAB (`fab-calcai`, right:10 bottom:88) and similar FABs. */
const FAB_CLEARANCE = 72;
const EDGE_PAD = 10;

function isMusicModulePath(pathname: string) {
  return (
    pathname === "/music" ||
    pathname.startsWith("/music/") ||
    pathname.includes("(tabs)/music") ||
    pathname.endsWith("/music")
  );
}

function isDeliveryOpsPath(pathname: string) {
  return (
    pathname === "/delivery" ||
    pathname.startsWith("/delivery/") ||
    pathname.includes("/driver-job") ||
    pathname.includes("/driver-dashboard") ||
    pathname.includes("/driver/dashboard")
  );
}

export function MusicMiniPlayer() {
  const { t } = useLanguage();
  const marketTabBarHeight = useTabBarHeight();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<PlayerState>(getPlayerState());
  const [keyboardH, setKeyboardH] = useState(0);
  const { width: sw, height: sh } = useWindowDimensions();

  const pan = useRef(new Animated.ValueXY({ x: state.floatX, y: state.floatY })).current;
  const dragOrigin = useRef({ x: state.floatX, y: state.floatY });

  useEffect(() => subscribeMusicPlayer(setState), []);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => {
      setKeyboardH(e.endCoordinates?.height ?? 0);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardH(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (state.uiMode === "floating" || state.uiMode === "edge_hidden") {
      pan.setValue({ x: state.floatX, y: state.floatY });
    }
  }, [state.uiMode, state.floatX, state.floatY, pan]);

  const inMusic = isMusicModulePath(pathname);
  const musicNav = MUSIC_TAB_BAR_CONTENT + (insets.bottom > 0 ? insets.bottom : 8);
  const bottomChrome = Math.max(inMusic ? musicNav : marketTabBarHeight, keyboardH > 0 ? keyboardH + 8 : 0);

  const clampFloat = (x: number, y: number) => {
    const minX = EDGE_PAD;
    const maxX = Math.max(minX, sw - FLOAT - EDGE_PAD);
    const minY = insets.top + 8;
    const maxY = Math.max(minY, sh - FLOAT - bottomChrome - 12);
    return {
      x: Math.max(minX, Math.min(maxX, x)),
      y: Math.max(minY, Math.min(maxY, y)),
    };
  };

  const snapToEdge = (x: number, y: number) => {
    const mid = sw / 2;
    const side = x + FLOAT / 2 < mid ? "left" : "right";
    const snappedX =
      side === "left"
        ? EDGE_PAD
        : Math.max(EDGE_PAD, sw - FLOAT - EDGE_PAD - FAB_CLEARANCE);
    const clamped = clampFloat(snappedX, y);
    return { ...clamped, side: side as "left" | "right" };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          (state.uiMode === "floating" || state.uiMode === "edge_hidden") &&
          (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6),
        onPanResponderGrant: () => {
          dragOrigin.current = { x: state.floatX, y: state.floatY };
        },
        onPanResponderMove: (_, g) => {
          if (state.uiMode === "edge_hidden") {
            const inward = state.edgeSide === "right" ? -g.dx : g.dx;
            if (inward > 20) {
              const restored = clampFloat(
                state.edgeSide === "right" ? sw - FLOAT - EDGE_PAD - FAB_CLEARANCE : EDGE_PAD,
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
          const nx = dragOrigin.current.x + g.dx;
          const ny = dragOrigin.current.y + g.dy;
          const snapped = snapToEdge(nx, ny);
          setMusicFloatPosition(snapped.x, snapped.y, snapped.side);
          setMusicUiMode("floating");
          Animated.spring(pan, {
            toValue: { x: snapped.x, y: snapped.y },
            useNativeDriver: false,
            bounciness: 5,
          }).start();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pan responders recreated when geometry / mode change
    [
      state.uiMode,
      state.edgeSide,
      state.floatX,
      state.floatY,
      sw,
      sh,
      pan,
      bottomChrome,
      insets.top,
    ],
  );

  // Lift floating vinyl above keyboard when it opens.
  useEffect(() => {
    if (state.uiMode !== "floating" && state.uiMode !== "edge_hidden") return;
    const clamped = clampFloat(state.floatX, state.floatY);
    if (clamped.x !== state.floatX || clamped.y !== state.floatY) {
      setMusicFloatPosition(clamped.x, clamped.y, state.edgeSide);
      pan.setValue(clamped);
    }
  }, [keyboardH, bottomChrome]);

  const track = state.track;
  if (!track) return null;
  if (state.chromeSuppressed) return null;
  if (pathname.includes("/music/now-playing") || state.uiMode === "full") return null;
  if (isDeliveryOpsPath(pathname)) return null;
  if (state.uiMode === "mini" || state.adBreakActive) return null;

  const cover = absoluteMusicUrl(track.cover_url);
  const spinning = state.isPlaying && !state.loading;

  const restoreMini = () => {
    setMusicUiMode("mini");
  };

  const openFull = () => {
    setMusicUiMode("full");
    router.push("/music/now-playing");
  };

  // EDGE_HIDDEN — slim peek handle (legacy persistence); pull or tap → floating vinyl / mini.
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
          testID="auto-musicminiplayer-509bea93"
          style={styles.edgeInner}
          onPress={() => {
            const restored = clampFloat(
              left ? EDGE_PAD : sw - FLOAT - EDGE_PAD - FAB_CLEARANCE,
              state.floatY,
            );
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

  // FLOATING — circular vinyl (tap restores mini; drag snaps to safe edges).
  if (state.uiMode === "floating") {
    return (
      <Animated.View
        {...panResponder.panHandlers}
        style={[styles.floatVinyl, { left: pan.x, top: pan.y }]}
        testID="music-floating-player"
      >
        <Pressable
          testID="music-floating-vinyl-tap"
          onPress={restoreMini}
          onLongPress={openFull}
          accessibilityRole="button"
          accessibilityLabel={t("music_restorePlayer") || "Restore mini player"}
          style={styles.floatHit}
        >
          <VinylDisc
            uri={cover}
            size={FLOAT}
            spinning={spinning}
            visible
            testID="music-floating-vinyl"
          />
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {Array.from({ length: 60 }, (_, i) => (
              <View
                key={i}
                style={[
                  StyleSheet.absoluteFill,
                  { alignItems: "center", transform: [{ rotate: `${i * 6}deg` }] },
                ]}
              >
                <View
                  style={{
                    width: 3.2,
                    height: 2.5,
                    backgroundColor:
                      state.durationMillis > 0 &&
                      i < Math.round((60 * state.positionMillis) / state.durationMillis)
                        ? musicTheme.orange
                        : "rgba(255,255,255,0.32)",
                  }}
                />
              </View>
            ))}
            <View
              style={{
                position: "absolute",
                bottom: 0,
                right: 0,
                padding: 4,
                borderRadius: 12,
                backgroundColor: musicTheme.orange,
              }}
            >
              <Feather name={spinning ? "bar-chart-2" : "play"} size={13} color="white" />
            </View>
          </View>
        </Pressable>
      </Animated.View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  floatVinyl: {
    position: "absolute",
    left: 0,
    top: 0,
    width: FLOAT,
    height: FLOAT,
    zIndex: 90,
    elevation: 18,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  floatHit: {
    width: FLOAT,
    height: FLOAT,
    borderRadius: FLOAT / 2,
  },
  edgeHandle: {
    position: "absolute",
    width: 36,
    height: 56,
    backgroundColor: musicTheme.emerald,
    zIndex: 90,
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
