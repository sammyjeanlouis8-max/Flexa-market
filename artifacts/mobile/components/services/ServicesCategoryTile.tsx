import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { SERVICES_FEATHER_GLYPH } from "@/lib/servicesCategoriesCatalog";
import { servicesTheme as T } from "@/lib/servicesTheme";

type IconName = React.ComponentProps<typeof Feather>["name"];

export function ServicesCategoryTile({
  href,
  labelKey,
  glyph,
  color,
  testID,
}: {
  href: string;
  labelKey: string;
  photo?: string;
  glyph?: string;
  color?: string;
  testID?: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const featherName = (SERVICES_FEATHER_GLYPH[glyph || ""] || glyph || "tool") as IconName;
  const accent = color || T.green;

  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push(href as any)}
      testID={testID}
      accessibilityRole="button"
    >
      <View style={[styles.iconWrap, { backgroundColor: `${accent}18` }]}>
        <Feather name={featherName} size={22} color={accent} />
      </View>
      <Text style={styles.label} numberOfLines={2}>
        {t(labelKey) || labelKey}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "23%",
    alignItems: "center",
    gap: 6,
    marginBottom: 12,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontSize: 10,
    fontWeight: "700",
    color: T.ink,
    textAlign: "center",
    lineHeight: 13,
  },
});
