import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ResizeMode, Video } from "expo-av";
import { MusicShell } from "@/components/music/MusicShell";
import { useLanguage } from "@/context/LanguageContext";
import {
  clearSponsoredAdHistory,
  clearUnseenSponsoredAdCount,
  loadSponsoredAdHistory,
  type SponsoredAdHistoryEntry,
} from "@/lib/musicAdBreak";
import { getPlayerState, pause, play, seek } from "@/lib/musicPlayer";
import { musicTheme } from "@/lib/musicTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function SponsoredAdsScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { t } = useLanguage();
  const [history, setHistory] = useState<SponsoredAdHistoryEntry[]>([]);
  const [watch, setWatch] = useState<SponsoredAdHistoryEntry | null>(null);
  const resumeRef = React.useRef<{ ms: number; shouldResume: boolean } | null>(null);

  const refresh = useCallback(async () => {
    setHistory(await loadSponsoredAdHistory());
    await clearUnseenSponsoredAdCount();
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onClear = () => {
    Alert.alert(t("music_sponsoredClearTitle"), t("music_sponsoredClearBody"), [
      { text: t("common_cancel"), style: "cancel" },
      {
        text: t("music_sponsoredClear"),
        style: "destructive",
        onPress: () => {
          void clearSponsoredAdHistory().then(refresh);
        },
      },
    ]);
  };

  const openProduct = (entry: SponsoredAdHistoryEntry) => {
    if (entry.productPath) router.push(entry.productPath as never);
  };

  const openWatch = (entry: SponsoredAdHistoryEntry) => {
    const st = getPlayerState();
    resumeRef.current = {
      ms: st.positionMillis,
      shouldResume: st.isPlaying,
    };
    if (st.isPlaying) void pause();
    setWatch(entry);
  };

  const closeWatch = () => {
    setWatch(null);
    const resume = resumeRef.current;
    resumeRef.current = null;
    if (!resume) return;
    void (async () => {
      try {
        await seek(resume.ms);
      } catch { /* */ }
      if (resume.shouldResume) await play();
    })();
  };

  return (
    <MusicShell
      title={t("music_sponsoredTitle")}
      showNav={false}
      headerRight={
        history.length ? (
          <Pressable testID="auto-sponsored-ads-4155f3e8" onPress={onClear} hitSlop={8}>
            <Text style={styles.clear}>{t("music_sponsoredClear")}</Text>
          </Pressable>
        ) : null
      }
    >
      <Text style={styles.subtitle}>{t("music_sponsoredSubtitle")}</Text>
      <ScrollView contentContainerStyle={styles.scroll}>
        {history.length === 0 ? (
          <Text style={styles.muted}>{t("music_sponsoredEmpty")}</Text>
        ) : (
          history.map((entry) => (
            <View key={entry.id} style={styles.row}>
              {entry.thumbnail ? (
                <Image source={{ uri: entry.thumbnail }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbFallback]}>
                  <Feather name="film" size={20} color={musicTheme.muted} />
                </View>
              )}
              <View style={styles.meta}>
                <Text style={styles.title} numberOfLines={2}>
                  {entry.advertiser || entry.title}
                </Text>
                <View style={styles.subRow}>
                  <Feather name="headphones" size={12} color={musicTheme.muted} />
                  <Text style={styles.sub} numberOfLines={1}>
                    {entry.heardInBackground ? t("music_sponsoredHeardBg") : t("music_sponsoredHeard")}
                  </Text>
                </View>
              </View>
              <Pressable testID="auto-sponsored-ads-59aed74a" style={styles.watch} onPress={() => openWatch(entry)}>
                <Feather name="play" size={12} color={musicTheme.charcoal} />
                <Text style={styles.watchText}>{t("music_sponsoredWatch")}</Text>
              </Pressable>
              {entry.productPath ? (
                <Pressable accessibilityRole="button" accessibilityLabel={tr("Shop")} testID="auto-sponsored-ads-99729b99" onPress={() => openProduct(entry)} hitSlop={8}>
                  <Feather name="shopping-bag" size={20} color={musicTheme.orange} />
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>

      <Modal visible={!!watch} animationType="slide" onRequestClose={closeWatch}>
        <View style={styles.modal}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="auto-sponsored-ads-de18498b" style={styles.modalClose} onPress={closeWatch}>
            <Feather name="x" size={28} color={musicTheme.white} />
          </Pressable>
          {watch ? (
            <Video
              source={{ uri: watch.videoUrl }}
              style={styles.modalVideo}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay
              useNativeControls
              onPlaybackStatusUpdate={(st) => {
                if (st.isLoaded && st.didJustFinish) closeWatch();
              }}
            />
          ) : null}
          <Text style={styles.modalNote}>{t("music_sponsoredReplayNote")}</Text>
        </View>
      </Modal>
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, paddingBottom: 120 },
  subtitle: {
    color: musicTheme.muted,
    fontSize: 13,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  clear: { color: musicTheme.orange, fontWeight: "700" },
  muted: { color: musicTheme.muted, marginTop: 12 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    marginBottom: 10,
    borderRadius: 16,
    backgroundColor: musicTheme.surface,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  thumb: { width: 72, height: 52, borderRadius: 8 },
  thumbFallback: {
    backgroundColor: "#121212",
    alignItems: "center",
    justifyContent: "center",
  },
  meta: { flex: 1, minWidth: 0 },
  title: { color: musicTheme.white, fontWeight: "800", fontSize: 14 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  sub: { color: "rgba(255,255,255,0.45)", fontSize: 12, flex: 1 },
  watch: {
    backgroundColor: musicTheme.orange,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  watchText: { color: musicTheme.charcoal, fontWeight: "800", fontSize: 12 },
  modal: {
    flex: 1,
    backgroundColor: musicTheme.charcoal,
    justifyContent: "center",
    padding: 16,
  },
  modalClose: { position: "absolute", top: 48, right: 16, zIndex: 2 },
  modalVideo: { width: "100%", aspectRatio: 9 / 16, maxHeight: "70%", alignSelf: "center" },
  modalNote: {
    color: musicTheme.muted,
    textAlign: "center",
    marginTop: 16,
    fontSize: 12,
  },
});