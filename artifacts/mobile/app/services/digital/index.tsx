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
import {
  fetchDigitalListings,
  type DigitalListing,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function DigitalServicesHomeScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [listings, setListings] = useState<DigitalListing[]>([]);
  const [mine, setMine] = useState<DigitalListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const country = user?.country || undefined;

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rows, own] = await Promise.all([
        fetchDigitalListings({ q: q.trim() || undefined, country, limit: 40 }, { token }),
        token
          ? fetchDigitalListings({ mine: true, limit: 40 }, { token }).catch(() => [] as DigitalListing[])
          : Promise.resolve([] as DigitalListing[]),
      ]);
      setListings(rows);
      setMine(own);
    } catch (e: any) {
      setError(e?.message || t("services_loadError") || "Could not load listings");
      setListings([]);
      setMine([]);
    }
  }, [q, country, token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <ServicesShell
      title={t("services_digitalServices") || "Digital Services"}
      subtitle={t("services_digitalMarketplace") || "Freelance marketplace"}
      scroll={false}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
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
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <Text style={styles.banner}>
          {t("services_checkoutDisabledBanner") ||
            "Browsing and listing are available. Paid checkout stays disabled until Apple App Store and Google Play payment requirements are verified."}
        </Text>

        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("services_searchDigital") || "Search digital services…"}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={() => void load()}
            testID="digital-services-search"
          />
        </View>

        <View style={styles.rowBetween}>
          <Pressable testID="auto-index-ece31f7f" onPress={() => router.push("/services" as any)}>
            <Text style={styles.link}>← {t("services_localServices") || "Local Services"}</Text>
          </Pressable>
          {token ? (
            <Pressable
              style={styles.cta}
              onPress={() => router.push("/services/digital/sell" as any)}
              testID="digital-create-gig"
            >
              <Text style={styles.ctaText}>{t("services_createGig") || "Create gig"}</Text>
            </Pressable>
          ) : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {mine.length > 0 ? (
          <View style={{ marginBottom: 16 }} testID="digital-my-gigs">
            <Text style={styles.sectionHead}>
              {t("services_myDigitalGigs") || "My gigs"}
            </Text>
            {mine.map((item) => (
              <Pressable
                key={`mine-${item.id}`}
                style={styles.card}
                onPress={() => router.push(`/services/digital/${item.id}` as any)}
                testID={`digital-mine-${item.id}`}
              >
                {item.coverImage ? (
                  <Image source={{ uri: item.coverImage }} style={styles.cover} />
                ) : (
                  <View style={[styles.cover, styles.coverPlaceholder]}>
                    <Feather name="image" size={22} color={T.muted} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cat} numberOfLines={1}>
                    {item.status === "draft"
                      ? t("services_draftBadge") || "Draft"
                      : item.category || t("services_digitalServices") || "Digital"}
                  </Text>
                  <Text style={styles.title} numberOfLines={2}>
                    {item.title}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={styles.sectionHead}>
          {t("services_digitalMarketplace") || "Freelance marketplace"}
        </Text>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 28 }} />
        ) : listings.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="zap" size={26} color={T.muted} />
            <Text style={styles.emptyTitle}>
              {t("services_noDigitalListings") || "No digital services published yet."}
            </Text>
          </View>
        ) : (
          listings.map((item) => (
            <Pressable
              key={item.id}
              style={styles.card}
              onPress={() => router.push(`/services/digital/${item.id}` as any)}
              testID={`digital-listing-${item.id}`}
            >
              {item.coverImage ? (
                <Image source={{ uri: item.coverImage }} style={styles.cover} />
              ) : (
                <View style={[styles.cover, styles.coverPlaceholder]}>
                  <Feather name="image" size={22} color={T.muted} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.cat} numberOfLines={1}>
                  {item.category || t("services_digitalServices") || "Digital"}
                </Text>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.description ? (
                  <Text style={styles.desc} numberOfLines={2}>
                    {item.description}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.35)",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
    color: T.ink,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: { flex: 1, paddingVertical: 12, color: T.ink, fontSize: 14 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    gap: 10,
  },
  link: { color: T.accent, fontWeight: "700", fontSize: 12 },
  cta: {
    backgroundColor: T.accent,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 12 },
  error: { color: "#b91c1c", fontSize: 12, marginBottom: 10 },
  empty: {
    alignItems: "center",
    padding: 28,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: T.line,
    gap: 8,
  },
  emptyTitle: { color: T.muted, fontSize: 13, textAlign: "center" },
  sectionHead: {
    fontSize: 14,
    fontWeight: "800",
    color: T.ink,
    marginBottom: 10,
  },
  card: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    marginBottom: 10,
  },
  cover: { width: 72, height: 72, borderRadius: 12, backgroundColor: T.blushSoft },
  coverPlaceholder: { alignItems: "center", justifyContent: "center" },
  cat: {
    fontSize: 10,
    fontWeight: "700",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  title: { marginTop: 2, fontSize: 15, fontWeight: "800", color: T.ink },
  desc: { marginTop: 4, fontSize: 12, color: T.muted, lineHeight: 16 },
});
