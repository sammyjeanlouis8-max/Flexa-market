/**
 * Artist earnings surface — real /music/artist/stats (no fabricated counts).
 * Free-launch: no Wallet CTA; estimated revenue may stay $0 until commerce.
 */
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MusicShell } from "@/components/music/MusicShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchArtistStats } from "@/lib/musicApi";
import { musicTheme } from "@/lib/musicTheme";

type EarningsState = {
  impressions: number;
  estimated: number;
  trackCount: number;
  freeLaunch: boolean;
  tracks: { id: number; title: string; valid_impressions?: number; play_count?: number }[];
};

export default function MusicEarningsScreen() {
  const { token, user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [data, setData] = useState<EarningsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setError(t("music_earningsSignIn") || "Sign in as an artist to view earnings.");
      return;
    }
    let alive = true;
    (async () => {
      try {
        const stats = await fetchArtistStats({ token });
        if (!alive) return;
        setData({
          impressions: Number(stats.totals.impressions || 0),
          estimated: Number(stats.totals.estimated || 0),
          trackCount: stats.tracks.length,
          freeLaunch: stats.freeLaunch !== false,
          tracks: stats.tracks.slice(0, 12).map((tr: any) => ({
            id: Number(tr.id),
            title: String(tr.title || t("music_earningsTrackFallback")),
            valid_impressions: Number(tr.valid_impressions || 0),
            play_count: Number(tr.play_count || 0),
          })),
        });
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : t("music_loadError"));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [token, t]);

  return (
    <MusicShell showNav>
      <ScrollView contentContainerStyle={styles.wrap}>
        <Text style={styles.h1}>{t("music_earningsTitle") || "Artist earnings"}</Text>
        <Text style={styles.sub}>
          {user?.name
            ? t("music_earningsHello").replace("{name}", user.name)
            : t("music_earningsArtist")}
        </Text>
        {loading ? (
          <ActivityIndicator color={musicTheme.orange} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.label}>{t("music_estimatedRevenue") || "Estimated revenue"}</Text>
              <Text style={styles.value}>${(data?.estimated ?? 0).toFixed(2)}</Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.label}>{t("music_validImpressions") || "Valid impressions"}</Text>
              <Text style={styles.value}>{data?.impressions ?? 0}</Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.label}>{t("music_yourTracks") || "Your tracks"}</Text>
              <Text style={styles.value}>{data?.trackCount ?? 0}</Text>
            </View>
            {data?.freeLaunch ? (
              <Text style={styles.note}>
                {t("music_earningsFreeLaunch") ||
                  "Free-launch: payouts and Wallet are not available in the native app. Estimated revenue stays at ledger values until commerce is enabled."}
              </Text>
            ) : null}
            {(data?.tracks || []).map((tr) => (
              <View key={tr.id} style={styles.trackRow}>
                <Text style={styles.trackTitle} numberOfLines={1}>
                  {tr.title}
                </Text>
                <Text style={styles.trackMeta}>
                  {t("music_earningsImpPlays")
                    .replace("{imp}", String(tr.valid_impressions ?? 0))
                    .replace("{plays}", String(tr.play_count ?? 0))}
                </Text>
              </View>
            ))}
          </>
        )}
        <Pressable style={styles.link} onPress={() => router.push("/music/upload")}>
          <Text style={styles.linkText}>{t("music_addMusic") || "Upload music"}</Text>
        </Pressable>
      </ScrollView>
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12, paddingBottom: 40 },
  h1: { color: musicTheme.white, fontSize: 24, fontWeight: "900" },
  sub: { color: musicTheme.muted, marginBottom: 8 },
  card: {
    backgroundColor: musicTheme.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: musicTheme.line,
  },
  label: { color: musicTheme.muted, fontSize: 12, fontWeight: "600" },
  value: { color: musicTheme.white, fontSize: 28, fontWeight: "900", marginTop: 4 },
  note: { color: musicTheme.muted, fontSize: 13, lineHeight: 18 },
  err: { color: musicTheme.danger },
  link: { marginTop: 8, alignSelf: "flex-start" },
  linkText: { color: musicTheme.orange, fontWeight: "800" },
  trackRow: {
    backgroundColor: musicTheme.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: musicTheme.line,
  },
  trackTitle: { color: musicTheme.white, fontWeight: "800", fontSize: 14 },
  trackMeta: { color: musicTheme.muted, fontSize: 12, marginTop: 4 },
});
