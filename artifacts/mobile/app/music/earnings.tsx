/**
 * Artist earnings surface (MUSIC-P1-011). Free-launch: no Wallet CTA — stats only.
 */
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { MusicShell } from "@/components/music/MusicShell";
import { useAuth } from "@/context/AuthContext";
import { getApiBase } from "@/lib/api";
import { musicTheme } from "@/lib/musicTheme";

type EarningsPayload = {
  estimated_revenue_usd?: number;
  valid_impressions?: number;
  track_count?: number;
  message?: string;
};

export default function MusicEarningsScreen() {
  const { token, user } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<EarningsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setError("Sign in as an artist to view earnings.");
      return;
    }
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${getApiBase()}/music/activity`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok) {
          setError(json.error || "Could not load earnings");
          return;
        }
        // Honest: do not invent revenue — show activity-derived counts only.
        const likes = Array.isArray(json.likes) ? json.likes.length : 0;
        const comments = Array.isArray(json.comments) ? json.comments.length : 0;
        setData({
          estimated_revenue_usd: 0,
          valid_impressions: likes + comments,
          track_count: undefined,
          message:
            "Free-launch: payouts and Wallet are not available in the native app. Estimated revenue stays $0 until Super Admin enables commerce.",
        });
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Failed");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [token]);

  return (
    <MusicShell showNav>
      <View style={styles.wrap}>
        <Text style={styles.h1}>Artist activity</Text>
        <Text style={styles.sub}>{user?.name ? `Hi, ${user.name}` : "Artist"}</Text>
        {loading ? (
          <ActivityIndicator color={musicTheme.orange} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.label}>Estimated revenue</Text>
              <Text style={styles.value}>$0.00</Text>
            </View>
            <View style={styles.card}>
              <Text style={styles.label}>Recent engagement events</Text>
              <Text style={styles.value}>{data?.valid_impressions ?? 0}</Text>
            </View>
            {data?.message ? <Text style={styles.note}>{data.message}</Text> : null}
          </>
        )}
        <Pressable style={styles.link} onPress={() => router.push("/music/upload")}>
          <Text style={styles.linkText}>Upload music</Text>
        </Pressable>
      </View>
    </MusicShell>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 12 },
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
});
