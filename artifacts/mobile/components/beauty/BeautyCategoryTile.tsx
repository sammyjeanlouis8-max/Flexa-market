import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { BEAUTY_CATEGORY_LABELS } from "@/lib/beautyCategoriesCatalog";
import { beautyCategoryLocalPhoto } from "@/lib/beautyCategoryLocalPhotos";
import { beautyTheme as T } from "@/lib/beautyTheme";

import { beautyGrid } from "@/lib/beautyGrid";

const FEATHER_BY_SLUG: Record<string, React.ComponentProps<typeof Feather>["name"]> = {
  "beauty-studio": "scissors",
  barbershop: "scissors",
  "nail-studio": "heart",
  "makeup-studio": "sunrise",
  "braids-locs": "wind",
  "spa-massage": "droplet",
  "lashes-brows": "eye",
  "skin-care": "sun",
  "wigs-extensions": "user",
  "bridal-beauty": "heart",
  "waxing-studio": "zap",
  "mobile-beauty": "truck",
  hair_styling: "scissors",
  braids: "wind",
  pedicure: "heart",
  makeup: "sunrise",
  eyelashes: "eye",
  eyebrows: "eye",
  facial_treatments: "sun",
};

export function BeautyCategoryTile({
  href,
  labelKey,
  photo,
  slug,
  testID,
  fallbackLabel,
}: {
  href: string;
  labelKey: string;
  photo: string;
  glyph?: string;
  /** Catalog slug — used for bundled local photo + icon. */
  slug?: string;
  testID?: string;
  fallbackLabel?: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const { width: winW } = useWindowDimensions();
  const [failedSource, setFailedSource] = useState<string | number>();
  const { tileWidth, tileHeight } = beautyGrid(winW);

  const translated = t(labelKey);
  const label =
    (translated && translated !== labelKey ? translated : "") ||
    fallbackLabel ||
    BEAUTY_CATEGORY_LABELS[labelKey] ||
    labelKey.replace(/^beauty_cat/, "").replace(/([A-Z])/g, " $1").trim();

  const local = slug ? beautyCategoryLocalPhoto(slug) : undefined;
  const showLocal = local != null && failedSource !== local && failedSource !== photo;
  const showRemote = !showLocal && !!photo && failedSource !== photo;
  const iconName = (slug && FEATHER_BY_SLUG[slug]) || "scissors";

  return (
    <Pressable
      style={[styles.card, { width: tileWidth, minHeight: tileHeight }]}
      onPress={() => router.push(href as any)}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={{ height: tileHeight }}>
        <LinearGradient
          colors={["#5C152C", "#8B2E4A", "#C4788E"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.iconBadge} pointerEvents="none">
          <Feather name={iconName} size={22} color="rgba(255,255,255,0.92)" />
        </View>
        {showLocal ? (
          <Image
            source={local}
            style={styles.img}
            contentFit="cover"
            transition={160}
            onError={() => setFailedSource(local)}
            recyclingKey={`beauty-cat-local-${slug}`}
          />
        ) : null}
        {showRemote ? (
          <Image
            source={{ uri: photo }}
            style={styles.img}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={180}
            recyclingKey={`beauty-cat-${href}-${photo.slice(-24)}`}
            onError={() => setFailedSource(photo)}
          />
        ) : null}
      </View>
      <View style={styles.pill}>
        <Text style={styles.label}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: T.roseDark,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  img: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  iconBadge: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    backgroundColor: T.white,
    paddingHorizontal: 5,
    paddingVertical: 7,
    flexGrow: 1,
    justifyContent: "center",
  },
  label: {
    textAlign: "center",
    fontSize: 13,
    fontWeight: "800",
    color: T.roseDark,
  },
});
