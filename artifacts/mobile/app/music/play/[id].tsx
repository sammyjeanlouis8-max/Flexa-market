/**
 * Public / deep-link player for a single track (MUSIC-P1-011 parity with web /music/play/:id).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { MusicShell } from "@/components/music/MusicShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { absoluteMusicUrl, fetchMusicTrack, type MusicTrack } from "@/lib/musicApi";
import { setQueue } from "@/lib/musicPlayer";
import { musicTheme } from "@/lib/musicTheme";
import { Image } from "expo-image";

export default function MusicPublicPlayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const { t } = useLanguage();
  const [track, setTrack] = useState<MusicTrack | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const found = await fetchMusicTrack(id, { token });
        if (!alive) return;
        setTrack(found);
        await setQueue([found], 0);
      } catch (e) {
        if (alive) {
          setTrack(null);
          setError(e instanceof Error ? e.message : t("music_loadError"));
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, t, token]);

  const cover = absoluteMusicUrl(track?.cover_url);

  return (
    <MusicShell showNav={false}>
      <View style={styles.wrap}>
        {loading ? (
          <ActivityIndicator color={musicTheme.orange} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : track ? (
          <>
            {cover ? (
              <Image source={{ uri: cover }} style={styles.cover} contentFit="cover" />
            ) : (
              <View style={[styles.cover, styles.coverFb]}>
                <Feather name="disc" size={64} color={musicTheme.emerald} />
              </View>
            )}
            <Text style={styles.title}>{track.title}</Text>
            <Text style={styles.artist}>{track.artist}</Text>
            <Pressable
              style={styles.cta}
              onPress={() => router.push("/music/now-playing")}
              testID="music-play-open-full"
            >
              <Text style={styles.ctaText}>{t("music_openPlayer")}</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 10 },
  cover: { width: 220, height: 220, borderRadius: 16, backgroundColor: musicTheme.surface },
  coverFb: { backgroundColor: "#1a3a2a", alignItems: "center", justifyContent: "center" },
  title: { color: musicTheme.white, fontSize: 22, fontWeight: "800", textAlign: "center" },
  artist: { color: musicTheme.muted, fontSize: 15, textAlign: "center" },
  cta: {
    marginTop: 12,
    backgroundColor: musicTheme.orange,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  ctaText: { color: musicTheme.white, fontWeight: "800" },
  err: { color: musicTheme.danger, textAlign: "center" },
});
