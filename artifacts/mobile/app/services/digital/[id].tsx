import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchDigitalListing,
  formatDigitalPackagePrice,
  updateDigitalListing,
  type DigitalListing,
  type DigitalPackage,
} from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function DigitalServiceDetailScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = Number(params.id);

  const [listing, setListing] = useState<DigitalListing | null>(null);
  const [packages, setPackages] = useState<DigitalPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!Number.isFinite(id) || id < 1) {
      setError("Not found");
      setListing(null);
      return;
    }
    setError(null);
    try {
      const data = await fetchDigitalListing(id, { token });
      setListing(data.listing);
      setPackages(data.packages);
    } catch (e: any) {
      setError(e?.message || "Not found");
      setListing(null);
      setPackages([]);
    }
  }, [id, token]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <ServicesShell title={t("services_digitalServices") || "Digital Services"} scroll={false}>
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }} testID="digital-service-detail">
        <Pressable testID="auto-id-47deb448" onPress={() => router.push("/services/digital" as any)} style={{ marginBottom: 12 }}>
          <Text style={styles.back}>← {t("services_digitalServices") || "Digital Services"}</Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error || !listing ? (
          <Text style={styles.error}>{error || "Not found"}</Text>
        ) : (
          <>
            {listing.coverImage ? (
              <Image source={{ uri: listing.coverImage }} style={styles.hero} />
            ) : null}
            <Text style={styles.cat}>{listing.category || "Digital"}</Text>
            <Text style={styles.title}>{listing.title}</Text>
            {listing.sellerName ? (
              <Text style={styles.seller}>{listing.sellerName}</Text>
            ) : null}
            <Text style={styles.body}>
              {listing.description ||
                t("services_noDescription") ||
                "No description provided."}
            </Text>

            <Text style={styles.section}>{t("services_packages") || "Packages"}</Text>
            {!packages.length ? (
              <Text style={styles.muted}>No packages yet.</Text>
            ) : (
              packages.map((pkg) => (
                <View key={pkg.id} style={styles.pkg}>
                  <View style={styles.pkgHead}>
                    <Text style={styles.pkgTitle}>
                      {pkg.tier}: {pkg.title}
                    </Text>
                    <Text style={styles.pkgPrice}>{formatDigitalPackagePrice(pkg)}</Text>
                  </View>
                  {pkg.description ? <Text style={styles.muted}>{pkg.description}</Text> : null}
                  <Text style={styles.meta}>
                    {pkg.delivery_days ?? "—"} days · {pkg.revisions ?? "—"} revisions
                  </Text>
                </View>
              ))
            )}

            {token &&
            listing.status === "draft" &&
            user?.id != null &&
            Number(listing.sellerId) === Number(user.id) ? (
              <Pressable
                testID="digital-publish-gig"
                style={[styles.publishBtn, publishing && { opacity: 0.6 }]}
                disabled={publishing}
                onPress={async () => {
                  setPublishing(true);
                  setError(null);
                  try {
                    await updateDigitalListing(id, { status: "published" }, { token });
                    await load();
                  } catch (e: any) {
                    setError(e?.message || "Could not publish");
                  } finally {
                    setPublishing(false);
                  }
                }}
              >
                {publishing ? (
                  <ActivityIndicator color={T.white} />
                ) : (
                  <Text style={styles.publishText}>
                    {t("services_publishGigCta") || "Publish gig"}
                  </Text>
                )}
              </Pressable>
            ) : null}

            <View style={styles.banner}>
              <Text style={styles.bannerText}>
                {t("services_checkoutDisabledBanner") ||
                  "Checkout is disabled until App Store and Google Play payment requirements are verified."}
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  back: { color: T.muted, fontSize: 13, fontWeight: "600" },
  error: { color: "#b91c1c", marginTop: 16, fontSize: 13 },
  publishBtn: {
    marginTop: 16,
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  publishText: { color: T.white, fontWeight: "800", fontSize: 14 },
  hero: {
    width: "100%",
    height: 180,
    borderRadius: 16,
    marginBottom: 14,
    backgroundColor: T.blushSoft,
  },
  cat: {
    fontSize: 11,
    fontWeight: "700",
    color: T.muted,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  title: { marginTop: 4, fontSize: 22, fontWeight: "900", color: T.ink, letterSpacing: -0.3 },
  seller: { marginTop: 4, fontSize: 13, color: T.muted, fontWeight: "600" },
  body: { marginTop: 12, fontSize: 14, lineHeight: 21, color: T.ink },
  section: { marginTop: 22, marginBottom: 10, fontSize: 14, fontWeight: "800", color: T.ink },
  muted: { color: T.muted, fontSize: 13, lineHeight: 18 },
  pkg: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 14,
    marginBottom: 10,
  },
  pkgHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    alignItems: "flex-start",
  },
  pkgTitle: { flex: 1, fontWeight: "800", color: T.ink, textTransform: "capitalize" },
  pkgPrice: { fontWeight: "700", color: T.ink, fontVariant: ["tabular-nums"] },
  meta: { marginTop: 8, fontSize: 11, color: T.muted },
  banner: {
    marginTop: 8,
    backgroundColor: "rgba(245, 158, 11, 0.12)",
    borderColor: "rgba(245, 158, 11, 0.35)",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 12,
  },
  bannerText: { color: T.ink, fontSize: 12, lineHeight: 17 },
});
