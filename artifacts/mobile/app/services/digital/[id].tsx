import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { fetchDigitalListing, type DigitalListing } from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function DigitalServiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const router = useRouter();
  const [listing, setListing] = useState<DigitalListing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchDigitalListing(id, { token })
      .then((data) => setListing(data.listing))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id, token]);

  return (
    <ServicesShell title="Digital gig" scroll={false}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {loading ? <ActivityIndicator color={T.accent} /> : null}
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {listing ? (
          <>
            {listing.coverImage ? (
              <Image source={{ uri: listing.coverImage }} style={styles.hero} />
            ) : null}
            <Text style={styles.title}>{listing.title}</Text>
            <Text style={styles.meta}>
              {listing.category || "Digital"} · {listing.status || "draft"}
            </Text>
            <View style={styles.banner}>
              <Feather name="info" size={14} color="#92400E" />
              <Text style={styles.bannerText}>
                Checkout is disabled. Contact the seller in Flexa Messages.
              </Text>
            </View>
            {listing.description ? (
              <Text style={styles.body}>{listing.description}</Text>
            ) : null}
            {(listing.gallery || []).length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
                {listing.gallery!.map((uri) => (
                  <Image key={uri} source={{ uri }} style={styles.thumb} />
                ))}
              </ScrollView>
            ) : null}
            <Pressable style={styles.back} onPress={() => router.back()}>
              <Text style={styles.backText}>Back</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  hero: { width: "100%", height: 200, borderRadius: 16, backgroundColor: T.blushSoft, marginBottom: 12 },
  title: { fontSize: 22, fontWeight: "900", color: T.ink },
  meta: { marginTop: 6, color: T.muted, fontWeight: "600" },
  banner: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    backgroundColor: "#FEF3C7",
    borderRadius: 12,
    padding: 12,
  },
  bannerText: { flex: 1, color: "#92400E", fontSize: 12, fontWeight: "600" },
  body: { marginTop: 14, color: T.ink, lineHeight: 20 },
  thumb: { width: 96, height: 96, borderRadius: 12, marginRight: 8, backgroundColor: T.blushSoft },
  back: { marginTop: 20, alignSelf: "flex-start" },
  backText: { color: T.accent, fontWeight: "800" },
  err: { color: "#B91C1C", fontWeight: "700" },
});
