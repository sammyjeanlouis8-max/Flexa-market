import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { BEAUTY_CATEGORY_LABELS } from "@/lib/beautyCategoriesCatalog";
import { beautyCategoryLocalPhoto } from "@/lib/beautyCategoryLocalPhotos";
import { beautyTheme as T } from "@/lib/beautyTheme";

/** Matches BeautyShell `body` horizontal padding (14 × 2). */
const SHELL_H_PAD = 28;
const GRID_GAP = 10;
/** Explicit ratio — do not rely on aspectRatio alone (collapses with absolute children). */
const TILE_RATIO = 5 / 4;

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
  glyph,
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
  const [imgFailed, setImgFailed] = useState(false);

  // Fixed width + height — avoid flex/% + aspectRatio collapse inside wrapping ScrollView.
  const { tileWidth, tileHeight } = useMemo(() => {
    const w = Math.max(148, Math.floor((winW - SHELL_H_PAD - GRID_GAP) / 2));
    return { tileWidth: w, tileHeight: Math.round(w / TILE_RATIO) };
  }, [winW]);

  const translated = t(labelKey);
  const label =
    (translated && translated !== labelKey ? translated : "") ||
    fallbackLabel ||
    BEAUTY_CATEGORY_LABELS[labelKey] ||
    labelKey.replace(/^beauty_cat/, "").replace(/([A-Z])/g, " $1").trim();

  const local = slug ? beautyCategoryLocalPhoto(slug) : undefined;
  const remoteOk = Boolean(photo) && !imgFailed && !local;
  const showLocal = local != null;
  const showRemote = remoteOk && !showLocal;
  const iconName = (slug && FEATHER_BY_SLUG[slug]) || "scissors";

  return (
    <Pressable
      style={[styles.card, { width: tileWidth, height: tileHeight, minHeight: tileHeight }]}
      onPress={() => router.push(href as any)}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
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
          recyclingKey={`beauty-cat-local-${slug}`}
        />
      ) : null}
      {showRemote ? (
        <Image
          source={{ uri: photo }}
          style={styles.img}
          contentFit="cover"
          transition={180}
          recyclingKey={`beauty-cat-${href}-${photo.slice(-24)}`}
          onError={() => setImgFailed(true)}
        />
      ) : null}
      <LinearGradient
        colors={["transparent", "rgba(26,18,20,0.55)"]}
        style={styles.fade}
        pointerEvents="none"
      />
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
    paddingBottom: 18,
  },
  fade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "48%",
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
    paddingVertical: 7,
  },
  glyph: { fontSize: 11 },
  label: {
    fontSize: 11,
    fontWeight: "800",
    color: T.roseDark,
    flexShrink: 1,
  },
});
