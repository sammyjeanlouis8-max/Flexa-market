import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ServicesCategoryTile } from "@/components/services/ServicesCategoryTile";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  SERVICES_DIGITAL_CATEGORIES,
  SERVICES_LOCAL_CATEGORIES,
  SERVICES_PRIMARY_CATEGORIES,
  type ServicesDomain,
} from "@/lib/servicesCategoriesCatalog";
import { SERVICES_DIGITAL_COVER, SERVICES_LOCAL_COVER } from "@/lib/servicesCategoryImages";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesCategoriesScreen() {
  const { t, tx } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ domain?: string }>();
  const domain: ServicesDomain | "all" =
    params.domain === "local" || params.domain === "digital" ? params.domain : "all";

  const goAdd = () => {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (domain === "digital") {
      router.push("/services/digital/sell" as any);
      return;
    }
    router.push("/services/onboarding" as any);
  };

  const tiles = useMemo(() => {
    if (domain === "local") return SERVICES_LOCAL_CATEGORIES;
    if (domain === "digital") return SERVICES_DIGITAL_CATEGORIES;
    return SERVICES_PRIMARY_CATEGORIES;
  }, [domain]);

  const title =
    domain === "local"
      ? t("services_localServices") || "Local Services"
      : domain === "digital"
        ? t("services_digitalServices") || "Digital Services"
        : t("services_allCategoriesTitle") || "All Services Categories";

  const subtitle =
    domain === "local"
      ? t("services_localServicesSubtitle") || "Home, repair, installation, maintenance."
      : domain === "digital"
        ? t("services_digitalServicesSubtitle") || "Design, programming, marketing, video."
        : t("services_allCategoriesSubtitle") || "Explore local trades and remote digital services.";

  const cover = domain === "digital" ? SERVICES_DIGITAL_COVER : SERVICES_LOCAL_COVER;

  return (
    <ServicesShell title={title} subtitle={subtitle} scroll={false}>
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingBottom: 88 }}>
          <View style={styles.hero}>
            <Image source={cover} style={StyleSheet.absoluteFillObject as any} resizeMode="cover" />
            <View style={styles.heroScrim} />
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.heroTitle}>{title}</Text>
              <Text style={styles.heroSub}>{subtitle}</Text>
            </View>
          </View>

          <View style={styles.chips}>
            {(
              [
                ["all", t("services_allDomains") || "All"],
                ["local", t("services_localServices") || "Local"],
                ["digital", t("services_digitalServices") || "Digital"],
              ] as const
            ).map(([key, label]) => (
              <Pressable
                testID={`services-domain-${key}`}
                accessibilityRole="button"
                accessibilityState={{ selected: domain === key }}
                key={key}
                style={[styles.chip, domain === key && styles.chipActive]}
                onPress={() =>
                  router.replace(
                    (key === "all" ? "/services/categories" : `/services/categories?domain=${key}`) as any,
                  )
                }
              >
                <Text style={[styles.chipText, domain === key && styles.chipTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.grid}>
            {tiles.map((c) => (
              <ServicesCategoryTile
                key={c.slug}
                href={c.href}
                labelKey={c.labelKey}
                photoSlug={c.photoSlug}
                glyph={c.glyph}
                color={c.color}
                testID={`services-all-cat-${c.slug}`}
              />
            ))}
          </View>

          <Text style={styles.notice}>
            {t("services_illustrativePhotosNotice")
              || "Category photographs are illustrative and do not depict registered providers."}
          </Text>

          <Pressable testID="auto-categories-050fa868" style={styles.back} onPress={() => router.navigate("/services" as any)}>
            <Text style={styles.backText}>{t("services_backHome") || "Back to Flexa Services"}</Text>
          </Pressable>
        </ScrollView>
        <Pressable
          testID="services-categories-add"
          style={[styles.fab, { bottom: Math.max(insets.bottom, 12) + 8 }]}
          onPress={goAdd}
          accessibilityRole="button"
          accessibilityLabel={tx("services_addCta", "Add service")}
        >
          <Feather name="plus" size={22} color="#fff" />
          <Text style={styles.fabText}>{tx("services_addCta", "Add")}</Text>
        </Pressable>
      </View>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: T.roseDark,
    borderRadius: 16,
    padding: 14,
    minHeight: 110,
    justifyContent: "center",
    marginBottom: 14,
    overflow: "hidden",
  },
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(10,61,40,0.55)",
  },
  heroTitle: { color: T.white, fontSize: 18, fontWeight: "900" },
  heroSub: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 4, lineHeight: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipActive: { backgroundColor: T.green, borderColor: T.green },
  chipText: { fontSize: 12, fontWeight: "800", color: T.ink },
  chipTextActive: { color: T.white },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  notice: { marginTop: 8, fontSize: 11, color: T.muted, lineHeight: 15 },
  back: { marginTop: 18, alignItems: "center", paddingVertical: 10 },
  backText: { color: T.accent, fontWeight: "800", fontSize: 13 },
  fab: {
    position: "absolute",
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.green,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  fabText: { color: "#fff", fontWeight: "900", fontSize: 15 },
});
