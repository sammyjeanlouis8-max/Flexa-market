import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BoostAudienceTargeting } from "@/components/boost/BoostAudienceTargeting";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchBoosterCampaigns, renewBoost, type BoosterCampaign } from "@/lib/boostApi";
import type { GeoPlace } from "@/lib/geoPlaces";
import { resolveMediaUrl } from "@/lib/mediaUrl";

const FOREST = "#146C43";
const ORANGE = "#F97316";

export default function BoostRenewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const params = useLocalSearchParams<{ boostId?: string }>();
  const boostId = Number(params.boostId || 0);
  const [campaign, setCampaign] = useState<BoosterCampaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [audienceMode, setAudienceMode] = useState<"keep" | "modify">("keep");
  const [places, setPlaces] = useState<GeoPlace[]>([]);
  const [radiusKm, setRadiusKm] = useState(10);
  const [nationwide, setNationwide] = useState(true);
  const [durationDays, setDurationDays] = useState(3);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token || !boostId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void fetchBoosterCampaigns({ token })
      .then((rows) => {
        if (cancelled) return;
        const found = rows.find((row) => row.boostId === boostId) ?? null;
        setCampaign(found);
        if (found?.durationDays && found.durationDays > 0) setDurationDays(found.durationDays);
        if (found?.audienceRadiusKm) setRadiusKm(found.audienceRadiusKm);
        setNationwide((found?.audienceType ?? "advantage_plus") !== "custom");
      })
      .catch((e) => {
        if (!cancelled) Alert.alert("Renew", e instanceof Error ? e.message : "Could not load campaign");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, boostId]);

  const audienceLabel = useMemo(() => {
    if (!campaign) return "";
    if ((campaign.audienceType ?? "advantage_plus") !== "custom") {
      return campaign.audienceCountry ? `Same audience · ${campaign.audienceCountry}` : "Same audience · nationwide";
    }
    const placesLabel = [
      campaign.audienceCity,
      ...(campaign.audienceCities ?? []),
      campaign.audienceState,
      campaign.audienceCountry,
    ].filter(Boolean);
    return placesLabel.length ? `Same audience · ${placesLabel.join(", ")}` : "Same audience";
  }, [campaign]);

  const thumb = resolveMediaUrl(campaign?.thumbnail || campaign?.posterUrl) || campaign?.thumbnail || null;
  const accountCountry = user?.country || country || campaign?.audienceCountry || "Haiti";

  const submit = async () => {
    if (!token || !campaign) return;
    if (audienceMode === "modify" && !nationwide && places.length === 0) {
      Alert.alert("Audience", "Choose at least one location, or keep the same audience.");
      return;
    }
    setBusy(true);
    try {
      const result = await renewBoost(
        campaign.boostId,
        {
          audienceMode,
          durationDays,
          audience: audienceMode === "modify"
            ? {
                country: accountCountry,
                audienceType: nationwide || places.length === 0 ? "advantage_plus" : "custom",
                places: !nationwide && places.length > 0 ? places : undefined,
                radiusKm: !nationwide && places.length > 0 ? radiusKm : undefined,
              }
            : undefined,
        },
        { token },
      );
      Alert.alert("Renewed", `This video is boosted again until ${new Date(result.expiresAt).toLocaleString()}.`, [
        { text: "My Videos", onPress: () => router.replace("/my-videos" as any) },
      ]);
    } catch (e) {
      Alert.alert("Renew failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/my-videos" as any))} style={styles.back}>
          <Feather name="arrow-left" size={20} color="#0F172A" />
        </Pressable>
        <Text style={styles.title}>Renew boost</Text>
      </View>
      {loading ? (
        <ActivityIndicator color={FOREST} style={{ marginTop: 32 }} />
      ) : !campaign ? (
        <Text style={styles.empty}>Campaign not found.</Text>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
          <View style={styles.preview}>
            {thumb ? (
              <Image
                source={{
                  uri: thumb,
                  headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                }}
                style={styles.thumb}
                contentFit="cover"
              />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]}>
                <Feather name="film" size={22} color={FOREST} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.campaignTitle}>{campaign.title}</Text>
              <Text style={styles.meta}>{audienceLabel}</Text>
            </View>
          </View>

          <Text style={styles.section}>Audience</Text>
          <Pressable
            style={[styles.choice, audienceMode === "keep" && styles.choiceOn]}
            onPress={() => setAudienceMode("keep")}
            testID="renew-keep-audience"
          >
            <Text style={styles.choiceTitle}>Keep same audience</Text>
            <Text style={styles.meta}>{audienceLabel}</Text>
          </Pressable>
          <Pressable
            style={[styles.choice, audienceMode === "modify" && styles.choiceOn]}
            onPress={() => setAudienceMode("modify")}
            testID="renew-modify-audience"
          >
            <Text style={styles.choiceTitle}>Modify audience</Text>
            <Text style={styles.meta}>Choose nationwide or local targeting for this renewal.</Text>
          </Pressable>

          {audienceMode === "modify" ? (
            <BoostAudienceTargeting
              country={accountCountry}
              token={token}
              places={places}
              onPlacesChange={setPlaces}
              radiusKm={radiusKm}
              onRadiusChange={setRadiusKm}
              nationwide={nationwide}
              onNationwideChange={setNationwide}
            />
          ) : null}

          <Text style={styles.section}>Duration</Text>
          <View style={styles.daysRow}>
            {[1, 3, 7].map((days) => (
              <Pressable
                key={days}
                style={[styles.dayChip, durationDays === days && styles.dayChipOn]}
                onPress={() => setDurationDays(days)}
              >
                <Text style={[styles.dayText, durationDays === days && styles.dayTextOn]}>
                  {days} day{days === 1 ? "" : "s"}
                </Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            style={[styles.renew, busy && { opacity: 0.6 }]}
            disabled={busy}
            onPress={() => void submit()}
            testID="renew-submit"
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.renewText}>Renew</Text>}
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  header: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, minHeight: 48 },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  empty: { margin: 24, color: "#64748B", fontWeight: "600" },
  preview: { flexDirection: "row", gap: 12, alignItems: "center", marginBottom: 16 },
  thumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: "#E2E8F0" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  campaignTitle: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  meta: { marginTop: 4, fontSize: 12, color: "#64748B", fontWeight: "600" },
  section: { marginTop: 8, marginBottom: 8, fontSize: 13, fontWeight: "800", color: "#0F172A" },
  choice: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 8,
  },
  choiceOn: { borderColor: FOREST, backgroundColor: "#ECFDF5" },
  choiceTitle: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  daysRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  dayChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
  },
  dayChipOn: { backgroundColor: FOREST, borderColor: FOREST },
  dayText: { fontWeight: "800", color: FOREST },
  dayTextOn: { color: "#fff" },
  renew: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
  },
  renewText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
