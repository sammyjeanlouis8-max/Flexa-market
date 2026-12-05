import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { usePathname, useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMusicPlayerOptional } from "@/context/MusicPlayerContext";
import colors from "@/constants/colors";

/** Persistent mini player — hidden on auth screens and when nothing is loaded. */
export function GlobalMiniPlayer() {
  const player = useMusicPlayerOptional();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  if (!player?.track) return null;
  if (pathname?.startsWith("/auth")) return null;
  if (player.expanded) return null;

  const cover = player.coverOf(player.track);
  const bottomPad = Math.max(insets.bottom, 8);

  return (
    <View style={[styles.wrap, { paddingBottom: bottomPad }]} pointerEvents="box-none">
      <Pressable
        style={styles.bar}
        onPress={() => player.setExpanded(true)}
        testID="music-mini-player"
        accessibilityRole="button"
        accessibilityLabel="Open full music player"
      >
        {cover ? (
          <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" />
        ) : (
          <View style={[styles.cover, styles.coverPh]}>
            <Feather name="music" size={18} color="#94A3B8" />
          </View>
        )}
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={1}>
            {player.track.title}
          </Text>
          <Text style={styles.artist} numberOfLines={1}>
            {player.track.artist || "Flexa Music"}
          </Text>
        </View>
        <Pressable
          style={styles.iconBtn}
          onPress={(e) => {
            e.stopPropagation?.();
            void player.playPrev();
          }}
          hitSlop={10}
          testID="music-mini-prev"
        >
          <Feather name="skip-back" size={20} color="#0F172A" />
        </Pressable>
        <Pressable
          style={styles.playBtn}
          onPress={(e) => {
            e.stopPropagation?.();
            void player.togglePlay();
          }}
          hitSlop={10}
          testID="music-mini-play"
        >
          <Feather name={player.playing ? "pause" : "play"} size={22} color="#fff" />
        </Pressable>
        <Pressable
          style={styles.iconBtn}
          onPress={(e) => {
            e.stopPropagation?.();
            void player.playNext();
          }}
          hitSlop={10}
          testID="music-mini-next"
        >
          <Feather name="skip-forward" size={20} color="#0F172A" />
        </Pressable>
      </Pressable>
      {/* Keep tab/music route reachable */}
      <Pressable
        style={styles.hiddenOpen}
        onPress={() => router.push("/music" as any)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 80,
    paddingHorizontal: 10,
  },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  cover: { width: 44, height: 44, borderRadius: 8, backgroundColor: "#F1F5F9" },
  coverPh: { alignItems: "center", justifyContent: "center" },
  meta: { flex: 1, minWidth: 0 },
  title: { fontSize: 13, fontWeight: "800", color: "#0F172A" },
  artist: { fontSize: 11, color: "#64748B", marginTop: 1 },
  iconBtn: { padding: 6 },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.light.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  hiddenOpen: { width: 0, height: 0 },
});
