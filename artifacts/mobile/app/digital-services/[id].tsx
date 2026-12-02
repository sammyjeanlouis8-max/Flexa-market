/**
 * Digital service listing detail — browse + packages; checkout disabled when gated.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchDigitalServiceListing,
  fetchDigitalServicesLaunch,
  formatDigitalMoney,
  type DigitalServiceListing,
} from "@/lib/digitalServicesApi";
import { isDigitalServicesCheckoutEnabled } from "@/lib/digitalServicesAccess";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function DigitalServiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const { t } = useLanguage();

  const [listing, setListing] = useState<DigitalServiceListing | null>(null);
  const [checkoutEnabled, setCheckoutEnabled] = useState(isDigitalServicesCheckoutEnabled());
  const [checkoutNote, setCheckoutNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [row, launch] = await Promise.all([
        fetchDigitalServiceListing(id, { token }),
        fetchDigitalServicesLaunch({ token }),
      ]);
      setListing(row);
      setCheckoutEnabled(Boolean(launch.checkoutEnabled));
      setCheckoutNote(launch.note ?? null);
    } catch (e) {
      setListing(null);
      setError(e instanceof Error ? e.message : t("digital_loadError"));
    }
  }, [id, t, token]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const onOrderPress = () => {
    if (!checkoutEnabled) {
      Alert.alert(
        t("digital_checkoutDisabledTitle"),
        checkoutNote || t("digital_checkoutDisabled"),
      );
      return;
    }
    Alert.alert(t("digital_checkoutDisabledTitle"), t("digital_checkoutSoon"));
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={8}
        >
          <Feather name="arrow-left" size={18} color={T.white} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {listing?.title || t("digital_detailTitle")}
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator color={T.accent} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.pad}>
          <Text style={styles.err}>{error}</Text>
          <Pressable onPress={() => void load()}>
            <Text style={styles.retry}>{t("common_retry")}</Text>
          </Pressable>
        </View>
      ) : listing ? (
        <ScrollView
          contentContainerStyle={{
            padding: 16,
            paddingBottom: insets.bottom + 28,
            gap: 14,
          }}
        >
          {listing.coverImageUrl ? (
            <Image
              source={{ uri: listing.coverImageUrl }}
              style={styles.hero}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.hero, styles.heroEmpty]}>
              <Feather name="monitor" size={32} color={T.green} />
            </View>
          )}

          <Text style={styles.title}>{listing.title}</Text>
          {listing.freelancer?.displayName ? (
            <Text style={styles.meta}>
              {listing.freelancer.displayName}
              {listing.freelancer.headline ? ` · ${listing.freelancer.headline}` : ""}
            </Text>
          ) : null}
          {listing.avgRating ? (
            <Text style={styles.meta}>
              ★ {Number(listing.avgRating).toFixed(1)}
              {listing.ratingCount ? ` (${listing.ratingCount})` : ""}
            </Text>
          ) : null}

          <Text style={styles.body}>{listing.description}</Text>

          {(listing.packages?.length ?? 0) > 0 ? (
            <View style={styles.packages}>
              <Text style={styles.section}>{t("digital_packages")}</Text>
              {listing.packages!.map((pkg) => (
                <View key={pkg.id} style={styles.pkg}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pkgTitle}>
                      {pkg.title || pkg.tier}
                    </Text>
                    {pkg.description ? (
                      <Text style={styles.pkgDesc} numberOfLines={3}>
                        {pkg.description}
                      </Text>
                    ) : null}
                    {pkg.deliveryDays != null ? (
                      <Text style={styles.pkgMeta}>
                        {t("digital_deliveryDays")}: {pkg.deliveryDays}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={styles.pkgPrice}>
                    {formatDigitalMoney(pkg.priceMinor, pkg.currency || listing.currency)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {!checkoutEnabled ? (
            <View style={styles.gateBanner} testID="digital-detail-checkout-off">
              <Feather name="lock" size={16} color="#9A3412" />
              <Text style={styles.gateText}>
                {checkoutNote || t("digital_checkoutDisabled")}
              </Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.orderBtn, !checkoutEnabled && styles.orderBtnDisabled]}
            onPress={onOrderPress}
            testID="digital-order-cta"
          >
            <Text style={styles.orderBtnText}>
              {checkoutEnabled ? t("digital_order") : t("digital_browseOnly")}
            </Text>
          </Pressable>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  header: {
    backgroundColor: T.green,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { flex: 1, color: T.white, fontWeight: "800", fontSize: 16 },
  pad: { padding: 16 },
  hero: { width: "100%", height: 180, borderRadius: 16 },
  heroEmpty: {
    backgroundColor: "rgba(15,92,58,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 22, fontWeight: "900", color: T.ink },
  meta: { fontSize: 13, color: T.muted },
  body: { fontSize: 14, lineHeight: 21, color: "#334155" },
  section: { fontSize: 15, fontWeight: "800", color: T.ink, marginBottom: 8 },
  packages: { gap: 8 },
  pkg: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  pkgTitle: { fontWeight: "800", color: T.ink, fontSize: 14 },
  pkgDesc: { color: T.muted, fontSize: 12, marginTop: 4, lineHeight: 16 },
  pkgMeta: { color: T.muted, fontSize: 11, marginTop: 4 },
  pkgPrice: { fontWeight: "900", color: T.green, fontSize: 14 },
  gateBanner: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    backgroundColor: "#FFF7ED",
    borderColor: "#FDBA74",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  gateText: { flex: 1, color: "#9A3412", fontSize: 12, lineHeight: 17, fontWeight: "600" },
  orderBtn: {
    height: 52,
    borderRadius: 999,
    backgroundColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  orderBtnDisabled: { backgroundColor: "#94A3B8" },
  orderBtnText: { color: T.white, fontWeight: "800", fontSize: 15 },
  err: { color: "#b91c1c" },
  retry: { color: T.accent, fontWeight: "800", marginTop: 8 },
});
