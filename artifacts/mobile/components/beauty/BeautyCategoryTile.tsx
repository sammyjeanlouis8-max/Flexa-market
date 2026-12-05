import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { BEAUTY_CATEGORY_LABELS } from "@/lib/beautyCategoriesCatalog";
import { beautyTheme as T } from "@/lib/beautyTheme";

/** Matches BeautyShell `body` horizontal padding (14 × 2). */
const SHELL_H_PAD = 28;
const GRID_GAP = 10;

export function BeautyCategoryTile({
  href,
  labelKey,
  photo,
  glyph,
  testID,
  fallbackLabel,
}: {
  href: string;
  labelKey: string;
  photo: string;
  glyph?: string;
  testID?: string;
  fallbackLabel?: string;
}) {
  const { t } = useLanguage();
  const router = useRouter();
  const { width: winW } = useWindowDimensions();
  const [imgFailed, setImgFailed] = useState(false);

  // Fixed width — avoid flex-grow inside a wrapping ScrollView row (collapses / eats viewport).
  const tileWidth = useMemo(
    () => Math.max(140, (winW - SHELL_H_PAD - GRID_GAP) / 2),
    [winW],
  );

  const translated = t(labelKey);
  const label =
    (translated && translated !== labelKey ? translated : "") ||
    fallbackLabel ||
    BEAUTY_CATEGORY_LABELS[labelKey] ||
    labelKey.replace(/^beauty_cat/, "").replace(/([A-Z])/g, " $1").trim();

  const showPhoto = Boolean(photo) && !imgFailed;

  return (
    <Pressable
      style={[styles.card, { width: tileWidth }]}
      onPress={() => router.push(href as any)}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {/* Always-visible blush base so the tile never reads as empty white while loading. */}
      <View style={[styles.img, styles.imgFallback]} pointerEvents="none">
        <Text style={styles.fallbackGlyph}>{glyph || "✦"}</Text>
      </View>
      {showPhoto ? (
        <Image
          source={{ uri: photo }}
          style={styles.img}
          contentFit="cover"
          transition={180}
          recyclingKey={`beauty-cat-${href}-${photo.slice(-24)}`}
          onError={() => setImgFailed(true)}
        />
      ) : null}
      <View style={styles.fade} pointerEvents="none" />
      <View style={styles.pill}>
        {glyph ? <Text style={styles.glyph}>{glyph}</Text> : null}
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    aspectRatio: 5 / 4,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "rgba(122,31,61,0.14)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  img: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  imgFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(122,31,61,0.22)",
  },
  fallbackGlyph: { fontSize: 28 },
  fade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "42%",
    backgroundColor: "rgba(26,18,20,0.32)",
  },
  pill: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 8,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  glyph: { fontSize: 11 },
  label: {
    fontSize: 11,
    fontWeight: "800",
    color: T.roseDark,
    flexShrink: 1,
  },
});
