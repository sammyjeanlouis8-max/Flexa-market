import { useLanguage } from "@/context/LanguageContext";
/**
 * Flexa TV — authorized native catalog + in-app playback.
 * Sources: Flexa uploads (videoKey) and approved embeds only — never YTS/vidsrc.
 */
import { Feather } from "@expo/vector-icons";
import { Audio, ResizeMode, Video } from "expo-av";
import { Image } from "expo-image";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppHeader } from "@/components/shell/AppHeader";
import colors from "@/constants/colors";
import { useAuth } from "@/context/AuthContext";
import { reportContent } from "@/lib/engagementApi";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { isFlexaTvEnabled } from "@/lib/flexaTvLaunch";
import { apiRequest, formatWhen } from "@/lib/request";
import { useScreenText } from "@/hooks/useScreenText";

type Program = {
  id: number;
  title: string;
  description?: string | null;
  type?: string | null;
  videoUrl?: string | null;
  videoKey?: string | null;
  thumbnailUrl?: string | null;
  durationMinutes?: number | null;
  scheduledAt?: string | null;
  seriesTitle?: string | null;
  viewCount?: number | null;
};

function isUnauthorizedHost(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const h = new URL(url).hostname.toLowerCase();
    return (
      h.includes("vidsrc.") ||
      h.includes("yts.") ||
      h.includes("torrent") ||
      h.includes("jikan.moe") ||
      h.includes("movies-api.accel.li")
    );
  } catch {
    return /vidsrc\.|yts\./i.test(url);
  }
}

function resolvePlayUri(p: Program): string | null {
  if (p.videoKey) {
    const key = p.videoKey.replace(/^\/+/, "");
    return resolveMediaUrl(`/api/storage/objects/${key}`) || null;
  }
  if (p.videoUrl && !isUnauthorizedHost(p.videoUrl)) {
    return resolveMediaUrl(p.videoUrl) || p.videoUrl;
  }
  return null;
}

function thumbUri(p: Program): string | undefined {
  return resolveMediaUrl(p.thumbnailUrl) || undefined;
}

export default function TvScreen() {
  const tr = useScreenText();
  const router = useRouter();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { token } = useAuth();
  const videoRef = useRef<Video>(null);
  const [now, setNow] = useState<Program | null>(null);
  const [schedule, setSchedule] = useState<Program[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [playing, setPlaying] = useState<Program | null>(null);
  const [playUri, setPlayUri] = useState<string | null>(null);
  const tvEnabled = isFlexaTvEnabled();

  const load = useCallback(async (mode: "initial" | "refresh" = "initial") => {
    if (!isFlexaTvEnabled()) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (mode === "refresh") setRefreshing(true);
    else setLoading(true);
    try {
      const [np, sch, prog] = await Promise.all([
        apiRequest<{ program: Program | null }>("/tv/now-playing"),
        apiRequest<{ schedule?: Program[] } | Program[]>("/tv/schedule").catch(() => ({ schedule: [] })),
        apiRequest<{ programs?: Program[] } | Program[]>("/tv/programs").catch(() => ({ programs: [] })),
      ]);
      setNow(np.program ?? null);
      const schList = Array.isArray(sch) ? sch : sch.schedule ?? [];
      const progList = Array.isArray(prog) ? prog : (prog as any).programs ?? [];
      setSchedule(schList);
      setPrograms(progList);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not load Flexa TV"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!isFlexaTvEnabled()) return;
      void load();
      return () => {
        void videoRef.current?.pauseAsync().catch(() => {});
        void videoRef.current?.unloadAsync().catch(() => {});
        setPlaying(null);
        setPlayUri(null);
      };
    }, [load]),
  );

  useEffect(() => {
    void Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
    }).catch(() => {});
  }, []);

  const play = async (p: Program) => {
    const uri = resolvePlayUri(p);
    if (!uri) {
      Alert.alert(
        tr("Not available in-app"),
        tr("This program has no authorized Flexa playback source. Only Flexa uploads and approved embeds can play here."),
      );
      return;
    }
    setPlaying(p);
    setPlayUri(uri);
    void apiRequest(`/tv/programs/${p.id}/view`, { method: "POST", body: {} }).catch(() => {});
  };

  const stopPlayback = () => {
    void videoRef.current?.pauseAsync().catch(() => {});
    void videoRef.current?.unloadAsync().catch(() => {});
    setPlaying(null);
    setPlayUri(null);
  };

  const reportProgram = (p: Program) => {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    Alert.alert(tr("Report program"), tr("Report this Flexa TV program to moderation?"), [
      { text: tr("Cancel"), style: "cancel" },
      {
        text: tr("Report"),
        style: "destructive",
        onPress: () =>
          void reportContent(
            { targetType: "tv_program", targetId: p.id, reason: "Inappropriate TV content" },
            token,
          )
            .then(() => Alert.alert(tr("Reported"), tr("Thanks — our team will review this program.")))
            .catch((e: unknown) =>
              Alert.alert(tr("Report failed"), e instanceof Error ? e.message : tr("Try again")),
            ),
      },
    ]);
  };

  const list = schedule.length ? schedule : programs;
  const heroHeight = Math.round(Math.min(width * 0.56, 240));

  const header = useMemo(
    () => (
      <View style={{ marginBottom: 14 }}>
        {error ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{error}</Text>
            <Pressable testID="auto-tv-e99d4a2d" onPress={() => void load()}>
              <Text style={styles.retry}>{tr("Retry")}</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.kicker}>FLEXA TV</Text>
        <Text style={styles.hero}>{tr("Now playing")}</Text>

        {now ? (
          <Pressable testID="auto-tv-71d68ebb" style={styles.nowCard} onPress={() => void play(now)}>
            {thumbUri(now) ? (
              <Image source={{ uri: thumbUri(now) }} style={[styles.nowThumb, { height: heroHeight }]} contentFit="cover" />
            ) : (
              <View style={[styles.nowThumb, styles.thumbFallback, { height: heroHeight }]}>
                <Feather name="tv" size={40} color="#F8FAFC" />
              </View>
            )}
            <View style={styles.nowOverlay}>
              <View style={styles.livePill}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>{now.type === "live" ? "LIVE" : tr("FEATURED")}</Text>
              </View>
              <Text style={styles.nowTitle} numberOfLines={2}>
                {now.title}
              </Text>
              {now.seriesTitle ? <Text style={styles.metaLight}>{now.seriesTitle}</Text> : null}
              <Text style={styles.metaLight} numberOfLines={2}>
                {now.description || tr("Tap to watch in Flexa")}
              </Text>
              <View style={styles.watchRow}>
                <Feather name="play-circle" size={18} color="#fff" />
                <Text style={styles.watchLabel}>{tr("Watch in app")}</Text>
              </View>
            </View>
          </Pressable>
        ) : (
          <View style={styles.emptyNow}>
            <Text style={styles.empty}>{tr("Nothing scheduled right now")}</Text>
            <Text style={[styles.empty, { marginTop: 4, fontWeight: "500" }]}>
              {tr("Authorized Flexa programs appear here when published.")}
            </Text>
          </View>
        )}

        <Text style={[styles.hero, { marginTop: 20 }]}>{tr("Schedule & catalog")}</Text>
      </View>
    ),
    [error, heroHeight, load, now],
  );

  if (!tvEnabled) {
    return (
      <View style={styles.root}>
        <AppHeader title="Flexa TV" showBack />
        <View style={[styles.center, { padding: 24, paddingBottom: 40 + insets.bottom }]}>
          <Text style={[styles.hero, { textAlign: "center" }]}>{t("guest_tv")}</Text>
          <Text style={[styles.empty, { marginTop: 12, textAlign: "center", lineHeight: 22 }]}>
            {t("guest_tvInfo")}
          </Text>
          <Pressable
            onPress={() => router.replace("/")}
            style={{
              marginTop: 20,
              backgroundColor: colors.flexaGreen,
              borderRadius: 12,
              paddingHorizontal: 20,
              paddingVertical: 12,
            }}
            accessibilityRole="button"
          >
            <Text style={{ color: "#fff", fontWeight: "700" }}>{t("guest_market")}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <AppHeader title="Flexa TV" showBack />
      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.flexaGreen} />
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(p) => String(p.id)}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void load("refresh")} tintColor={colors.flexaGreen} />
          }
          contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }}
          ListHeaderComponent={header}
          ListEmptyComponent={
            !error ? (
              <View style={styles.center}>
                <Text style={styles.empty}>{tr("No programs available")}</Text>
                <Pressable testID="auto-tv-7e0ca4e7" onPress={() => router.push("/help-center")}>
                  <Text style={styles.retry}>{t("guest_center")}</Text>
                </Pressable>
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const thumb = thumbUri(item);
            const canPlay = Boolean(resolvePlayUri(item));
            return (
              <View style={styles.row}>
                <Pressable testID="auto-tv-cd0177bf" style={styles.rowMain} onPress={() => void play(item)}>
                  {thumb ? (
                    <Image source={{ uri: thumb }} style={styles.rowThumb} contentFit="cover" />
                  ) : (
                    <View style={[styles.rowThumb, styles.thumbFallback]}>
                      <Feather name="film" size={20} color="#CBD5E1" />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.meta}>
                      {[
                        item.type,
                        item.durationMinutes ? `${item.durationMinutes} min` : null,
                        formatWhen(item.scheduledAt),
                        canPlay ? "In-app" : "Unavailable",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={tr("Report")} testID={`tv-report-${item.id}`} onPress={() => reportProgram(item)} hitSlop={8}>
                  <Feather name="flag" size={18} color="#DC2626" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={tr("Play")} onPress={() => void play(item)} hitSlop={8} disabled={!canPlay}>
                  <Feather name="play-circle" size={24} color={canPlay ? colors.flexaGreen : "#CBD5E1"} />
                </Pressable>
              </View>
            );
          }}
        />
      )}

      {playing && playUri ? (
        <View style={[styles.playerSheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.playerHeader}>
            <Text style={styles.playerTitle} numberOfLines={1}>
              {playing.title}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="tv-player-close" onPress={stopPlayback} hitSlop={10}>
              <Feather name="x" size={22} color="#F8FAFC" />
            </Pressable>
          </View>
          <Video
            ref={videoRef}
            style={styles.player}
            source={{ uri: playUri }}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay
            onError={() => {
              Alert.alert(tr("Playback error"), tr("Could not play this authorized source. Try again later."));
              stopPlayback();
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0B1220" },
  center: { alignItems: "center", justifyContent: "center", padding: 24 },
  kicker: {
    color: colors.flexaGreen,
    fontWeight: "800",
    letterSpacing: 1.4,
    fontSize: 11,
    marginBottom: 4,
  },
  hero: { fontSize: 22, fontWeight: "800", color: "#F8FAFC", marginBottom: 10 },
  banner: { backgroundColor: "#450A0A", padding: 10, borderRadius: 10, marginBottom: 10 },
  bannerText: { color: "#FECACA" },
  retry: { color: colors.flexaGreen, fontWeight: "700", marginTop: 4 },
  nowCard: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "#1F2937",
  },
  nowThumb: { width: "100%", backgroundColor: "#1E293B" },
  thumbFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "#1E293B" },
  nowOverlay: { padding: 14, gap: 4 },
  livePill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(220,38,38,0.2)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 4,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#EF4444" },
  liveText: { color: "#FCA5A5", fontWeight: "800", fontSize: 10, letterSpacing: 0.8 },
  nowTitle: { color: "#fff", fontWeight: "800", fontSize: 18 },
  metaLight: { color: "#94A3B8", fontSize: 13 },
  watchRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  watchLabel: { color: "#fff", fontWeight: "700" },
  emptyNow: {
    backgroundColor: "#111827",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1F2937",
    padding: 16,
  },
  empty: { color: "#94A3B8", fontWeight: "600" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#111827",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1F2937",
    padding: 10,
    marginBottom: 10,
  },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  rowThumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: "#1E293B" },
  rowTitle: { fontWeight: "700", color: "#F8FAFC", fontSize: 15 },
  meta: { color: "#94A3B8", fontSize: 12, marginTop: 3 },
  playerSheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#020617",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 12,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderColor: "#1E293B",
  },
  playerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    gap: 12,
  },
  playerTitle: { color: "#F8FAFC", fontWeight: "700", flex: 1 },
  player: { width: "100%", height: 220, backgroundColor: "#000", borderRadius: 12 },
});
