import { useRouter } from "expo-router";
import React from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ServicesCategoryTile } from "@/components/services/ServicesCategoryTile";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useLanguage } from "@/context/LanguageContext";
import { SERVICES_PRIMARY_CATEGORIES } from "@/lib/servicesCategoriesCatalog";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesCategoriesScreen() {
  const { t } = useLanguage();
  const router = useRouter();

  return (
    <ServicesShell
      title={t("services_allCategoriesTitle") || "All Services Categories"}
      subtitle={t("services_allCategoriesSubtitle") || "Explore all local trades and pro services."}
      scroll={false}
    >
      <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
        <View style={styles.hero}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={styles.heroTitle}>
              {t("services_allCategoriesTitle") || "All Service Categories"}
            </Text>
            <Text style={styles.heroSub}>
              {t("services_allCategoriesSubtitle") || "Explore all local trades and pro services."}
            </Text>
          </View>
          <Image
            source={{
              uri: "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=400&q=80",
            }}
            style={styles.heroImg}
          />
        </View>

        <View style={styles.grid}>
          {SERVICES_PRIMARY_CATEGORIES.map((c) => (
            <ServicesCategoryTile
              key={c.slug}
              href={c.href}
              labelKey={c.labelKey}
              glyph={c.glyph}
              color={c.color}
              testID={`services-all-cat-${c.slug}`}
            />
          ))}
        </View>

        <Pressable style={styles.back} onPress={() => router.push("/services" as any)}>
          <Text style={styles.backText}>{t("services_backHome") || "Back to Flexa Services"}</Text>
        </Pressable>
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: T.roseDark,
    borderRadius: 16,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
    overflow: "hidden",
  },
  heroTitle: { color: T.white, fontSize: 18, fontWeight: "900" },
  heroSub: { color: "rgba(255,255,255,0.75)", fontSize: 12, marginTop: 4, lineHeight: 16 },
  heroImg: { width: 72, height: 72, borderRadius: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  back: { marginTop: 18, alignItems: "center", paddingVertical: 10 },
  backText: { color: T.accent, fontWeight: "800", fontSize: 13 },
});
