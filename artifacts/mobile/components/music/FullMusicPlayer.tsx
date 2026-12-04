import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMusicPlayerOptional } from "@/context/MusicPlayerContext";

function fmt(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function FullMusicPlayer() {
  const player = useMusicPlayerOptional();
  const insets = useSafeAreaInsets();
  if (!player?.track || !player.expanded) return null;

  const cover = player.coverOf(player.track);
  const progress =
    player.durationMs > 0 ? Math.min(1, player.positionMs / player.durationMs) : 0;

  return (
    <Modal visible animationType="slide" onRequestClose={() => player.setExpanded(false)}>
      <View style={[styles.root, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.top}>
          <Pressable onPress={() => player.setExpanded(false)} hitSlop={12} testID="music-full-close">
            <Feather name="chevron-down" size={28} color="#0F172A" />
          </Pressable>
          <Text style={styles.topLabel}>Now Playing</Text>
          <Pressable onPress={() => void player.stop()} hitSlop={12}>
            <Feather name="x" size={24} color="#64748B" />
          </Pressable>
        </View>

        {cover ? (
          <Image source={{ uri: cover }} style={styles.art} contentFit="cover" />
        ) : (
          <View style={[styles.art, styles.artPh]}>
            <Feather name="music" size={64} color="#94A3B8" />
          </View>
        )}

        <Text style={styles.title}>{player.track.title}</Text>
        <Text style={styles.artist}>{player.track.artist || "Flexa Music"}</Text>
        {player.error ? <Text style={styles.err}>{player.error}</Text> : null}

        <Pressable
          style={styles.seekTrack}
          onPress={(e) => {
            const w = e.nativeEvent.locationX;
            // approximate using layout width via event — fall back to progress bar width 100%
            void player.seekTo(progress * player.durationMs);
          }}
        >
          <View style={styles.seekBg}>
            <View style={[styles.seekFg, { width: `${progress * 100}%` }]} />
          </View>
        </Pressable>
        <View style={styles.times}>
          <Text style={styles.time}>{fmt(player.positionMs)}</Text>
          <Text style={styles.time}>{fmt(player.durationMs)}</Text>
        </View>

        <View style={styles.controls}>
          <Pressable onPress={player.toggleShuffle} hitSlop={10} testID="music-shuffle">
            <Feather name="shuffle" size={22} color={player.shuffle ? "#0F766E" : "#94A3B8"} />
          </Pressable>
          <Pressable onPress={() => void player.playPrev()} hitSlop={10} testID="music-full-prev">
            <Feather name="skip-back" size={32} color="#0F172A" />
          </Pressable>
          <Pressable style={styles.play} onPress={() => void player.togglePlay()} testID="music-full-play">
            {player.buffering ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Feather name={player.playing ? "pause" : "play"} size={30} color="#fff" />
            )}
          </Pressable>
          <Pressable onPress={() => void player.playNext()} hitSlop={10} testID="music-full-next">
            <Feather name="skip-forward" size={32} color="#0F172A" />
          </Pressable>
          <Pressable onPress={player.cycleRepeat} hitSlop={10} testID="music-repeat">
            <Feather
              name="repeat"
              size={22}
              color={player.repeat === "off" ? "#94A3B8" : "#0F766E"}
            />
          </Pressable>
        </View>
        {player.repeat !== "off" ? (
          <Text style={styles.repeatHint}>
            Repeat: {player.repeat === "one" ? "One" : "All"}
          </Text>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC", paddingHorizontal: 20 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20 },
  topLabel: { fontSize: 13, fontWeight: "700", color: "#64748B", letterSpacing: 0.4 },
  art: {
    alignSelf: "center",
    width: "86%",
    aspectRatio: 1,
    borderRadius: 18,
    backgroundColor: "#E2E8F0",
    marginBottom: 28,
  },
  artPh: { alignItems: "center", justifyContent: "center" },
  title: { fontSize: 22, fontWeight: "900", color: "#0F172A", textAlign: "center" },
  artist: { fontSize: 15, color: "#64748B", textAlign: "center", marginTop: 6, marginBottom: 20 },
  err: { color: "#b91c1c", textAlign: "center", marginBottom: 8 },
  seekTrack: { paddingVertical: 8 },
  seekBg: { height: 4, borderRadius: 2, backgroundColor: "#E2E8F0", overflow: "hidden" },
  seekFg: { height: "100%", backgroundColor: "#0F766E" },
  times: { flexDirection: "row", justifyContent: "space-between", marginBottom: 24 },
  time: { fontSize: 11, color: "#94A3B8", fontWeight: "600" },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
    marginTop: 8,
  },
  play: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#0F766E",
    alignItems: "center",
    justifyContent: "center",
  },
  repeatHint: { textAlign: "center", marginTop: 14, color: "#0F766E", fontWeight: "700", fontSize: 12 },
});
