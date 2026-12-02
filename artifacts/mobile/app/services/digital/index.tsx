import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchDigitalListings, type DigitalListing } from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function DigitalServicesHomeScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<DigitalListing[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(
        await fetchDigitalListings(
          { q: q.trim() || undefined, country: user?.country || undefined, limit: 30 },
          { token },
        ),
      );
    } catch (e: any) {
      setError(e?.message || "Could not load digital services");
      setRows([]);
    }
  }, [q, token, user?.country]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <ServicesShell
      title={t("services_digitalTitle") || "Digital Services"}
      scroll={false}
    >
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            Digital checkout is disabled. Browse published gigs and message sellers.
          </Text>
        </View>

        <Pressable
          style={styles.sellBtn}
          onPress={() => router.push("/services/digital/sell" as any)}
          testID="digital-create-gig"
        >
          <Feather name="plus" size={16} color="#fff" />
          <Text style={styles.sellBtnText}>Create gig</Text>
        </Pressable>

        <View style={styles.searchRow}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search digital services"
            placeholderTextColor={T.muted}
            style={styles.search}
            onSubmitEditing={() => void load()}
          />
          <Pressable style={styles.searchBtn} onPress={() => void load()}>
            <Feather name="search" size={16} color="#fff" />
          </Pressable>
        </View>

        {loading ? <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} /> : null}
        {error ? <Text style={styles.err}>{error}</Text> : null}
        {!loading && !rows.length ? (
          <Text style={styles.empty}>No published digital services yet.</Text>
        ) : null}

        {rows.map((item) => (
          <Pressable
            key={item.id}
            style={styles.card}
            onPress={() => router.push(`/services/digital/${item.id}` as any)}
          >
            {item.coverImage ? (
              <Image source={{ uri: item.coverImage }} style={styles.cover} />
            ) : (
              <View style={[styles.cover, styles.coverEmpty]}>
                <Feather name="monitor" size={22} color={T.muted} />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.title} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {item.category || "Digital"} · {item.sellerName || "Seller"}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: "#FEF3C7",
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  bannerText: { color: "#92400E", fontSize: 12, fontWeight: "600" },
  sellBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  sellBtnText: { color: "#fff", fontWeight: "800" },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  search: {
    flex: 1,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: T.white,
    color: T.ink,
  },
  searchBtn: {
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  card: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.line,
    padding: 10,
    marginBottom: 10,
  },
  cover: { width: 64, height: 64, borderRadius: 10, backgroundColor: T.blushSoft },
  coverEmpty: { alignItems: "center", justifyContent: "center" },
  title: { fontWeight: "800", color: T.ink, fontSize: 14 },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  empty: { textAlign: "center", color: T.muted, marginTop: 24 },
  err: { color: "#B91C1C", marginBottom: 8, fontWeight: "700" },
});
