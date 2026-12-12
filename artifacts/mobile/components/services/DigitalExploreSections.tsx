import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { SERVICES_FEATHER_GLYPH } from "@/lib/servicesCategoriesCatalog";
import {
  DIGITAL_EXPLORE_CANVAS,
  DIGITAL_EXPLORE_GROUPS,
  DIGITAL_EXPLORE_TILE_FOOTER,
  digitalCategoriesForGroup,
} from "@/lib/servicesDigitalHomeGroups";
import { servicesTheme as T } from "@/lib/servicesTheme";

type IconName = React.ComponentProps<typeof Feather>["name"];

/**
 * Fiverr Accueil-style explore: section titles + horizontal illustration tiles
 * (colorful top / dark label footer). Used on Services hub (digital) and /services/digital.
 */
export function DigitalExploreSections({
  darkCanvas = true,
  testID = "digital-explore-sections",
}: {
  darkCanvas?: boolean;
  testID?: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();

  return (
    <View style={[styles.wrap, darkCanvas && styles.wrapDark]} testID={testID}>
      {DIGITAL_EXPLORE_GROUPS.map((group) => {
        const cats = digitalCategoriesForGroup(group);
        if (!cats.length) return null;
        return (
          <View key={group.id} style={styles.section} testID={`digital-group-${group.id}`}>
            <Text style={[styles.sectionTitle, darkCanvas && styles.sectionTitleDark]}>
              {t(group.titleKey) || group.titleFallback}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hPad}
            >
              {cats.map((cat) => {
                const featherName = (SERVICES_FEATHER_GLYPH[cat.glyph] || "zap") as IconName;
                return (
                  <Pressable
                    key={`${group.id}-${cat.slug}-${cat.exploreLabelKey}`}
                    style={styles.tile}
                    onPress={() =>
                      router.push(
                        `/services/digital?q=${encodeURIComponent(cat.slug.replace(/-/g, " "))}` as any,
                      )
                    }
                    testID={`digital-explore-${cat.slug}`}
                  >
                    <LinearGradient colors={cat.gradient} style={styles.art}>
                      <View style={styles.artBadge}>
                        <Feather name={featherName} size={34} color="rgba(255,255,255,0.95)" />
                      </View>
                    </LinearGradient>
                    <View style={styles.footer}>
                      <Text style={styles.footerLabel} numberOfLines={2}>
                        {t(cat.exploreLabelKey) || t(cat.labelKey) || cat.slug}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  wrapDark: {
    backgroundColor: DIGITAL_EXPLORE_CANVAS,
    borderRadius: 18,
    marginBottom: 14,
    paddingBottom: 16,
  },
  section: { marginBottom: 20 },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: T.ink,
    marginBottom: 14,
    letterSpacing: -0.3,
  },
  sectionTitleDark: { color: T.white },
  hPad: { paddingRight: 8, gap: 12 },
  tile: {
    width: 148,
    borderRadius: 14,
    overflow: "hidden",
    marginRight: 2,
    backgroundColor: DIGITAL_EXPLORE_TILE_FOOTER,
  },
  art: {
    width: "100%",
    height: 118,
    alignItems: "center",
    justifyContent: "center",
  },
  artBadge: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: "rgba(0,0,0,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  footer: {
    backgroundColor: DIGITAL_EXPLORE_TILE_FOOTER,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 52,
    justifyContent: "center",
  },
  footerLabel: {
    color: T.white,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 17,
  },
});
