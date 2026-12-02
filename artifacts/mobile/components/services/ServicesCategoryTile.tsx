import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { SERVICES_FEATHER_GLYPH } from "@/lib/servicesCategoriesCatalog";
import { servicesCategoryImage } from "@/lib/servicesCategoryImages";
import { servicesTheme as T } from "@/lib/servicesTheme";

type IconName = React.ComponentProps<typeof Feather>["name"];

export function ServicesCategoryTile({
  href,
  labelKey,
  photoSlug,
  glyph,
  color,
  testID,
}: {
  href: string;
  labelKey: string;
  photoSlug?: string;
  glyph?: string;
  color?: string;
  testID?: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const featherName = (SERVICES_FEATHER_GLYPH[glyph || ""] || glyph || "tool") as IconName;
  const accent = color || T.green;
  const bundled = photoSlug ? servicesCategoryImage(photoSlug) : undefined;
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push(href as any)}
      testID={testID}
      accessibilityRole="button"
    >
      <View style={styles.photoWrap}>
        {bundled && !imgFailed ? (
          <Image
            source={bundled}
            style={styles.photo}
            resizeMode="cover"
            onError={() => setImgFailed(true)}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={[styles.fallback, { backgroundColor: `${accent}18` }]}>
            <Feather name={featherName} size={22} color={accent} />
          </View>
        )}
      </View>
      <View style={styles.meta}>
        <View style={[styles.iconChip, { backgroundColor: `${accent}18` }]}>
          <Feather name={featherName} size={12} color={accent} />
        </View>
        <Text style={styles.label} numberOfLines={2}>
          {t(labelKey) || labelKey}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "31.5%",
    marginBottom: 12,
    borderRadius: 14,
    backgroundColor: T.white,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    shadowColor: "#0F281E",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  photoWrap: {
    width: "100%",
    aspectRatio: 4 / 3,
    backgroundColor: "rgba(15,92,58,0.06)",
  },
  photo: { width: "100%", height: "100%" },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  iconChip: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    flex: 1,
    fontSize: 10,
    fontWeight: "700",
    color: T.ink,
    lineHeight: 13,
  },
});
