import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Audio, ResizeMode, Video } from "expo-av";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  AppState,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  HOME_METRICS,
  homeCardWidth,
  homeImageHeight,
} from "@/constants/layoutMetrics";
import { useLanguage } from "@/context/LanguageContext";
import type { Listing } from "@/lib/api";
import { resolveMediaUrl, toPlayableVideoUrl } from "@/lib/mediaUrl";
import { useScreenText } from "@/hooks/useScreenText";

interface ListingCardProps {
  item: Listing;
  onFavoriteToggle?: (id: number, isFav: boolean) => void;
  isFavorited?: boolean;
  priceOnly?: boolean;
  width?: number;
  /** When true, muted-loop the seller product video (search / category grids). */
  videoActive?: boolean;
}

export function ListingCard({
  item,
  onFavoriteToggle,
  isFavorited = false,
  priceOnly = false,
  width,
  videoActive = false,
}: ListingCardProps) {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { width: winW } = useWindowDimensions();
  // Match WebView: square media at the same useful width (169@390, 154@360).
  const cardWidth = width ?? (priceOnly ? (winW - 14) / 3 : homeCardWidth(winW));
  const imageHeight = width != null
    ? Math.round(cardWidth)
    : priceOnly
      ? Math.round(cardWidth * 4 / 3)
      : homeImageHeight(winW);

  const imageUri = resolveMediaUrl(item.images?.[0]);
  const playableVideo = toPlayableVideoUrl(item.listingVideoUrl) || undefined;
  const videoRef = useRef<Video>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [userUnmuted, setUserUnmuted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  /** Mount one native player only for the active autoplay tile. */
  const mountPlayer = Boolean(playableVideo) && videoActive;
  const shouldPlay = mountPlayer && appActive;
  const price = Number(item.price || 0);
  const currency =
    item.currency === "HTG" ? "G" : item.currency === "DOP" ? "RD$" : "$";
  const imgCount = item.images?.length ?? 0;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppActive(next === "active");
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    setUserUnmuted(false);
    setIsPlaying(false);
  }, [playableVideo]);

  useEffect(() => {
    const player = videoRef.current;
    if (!player || !mountPlayer) return;
    void player.setIsMutedAsync(!userUnmuted).catch(() => {});
  }, [userUnmuted, mountPlayer]);

  useEffect(() => {
    if (!shouldPlay) return;
    void Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => {});
  }, [shouldPlay]);

  useEffect(() => {
    if (mountPlayer) return;
    const player = videoRef.current;
    if (!player) return;
    void player.pauseAsync().catch(() => {});
    void player.unloadAsync().catch(() => {});
    setIsPlaying(false);
  }, [mountPlayer]);

  useEffect(() => {
    return () => {
      const player = videoRef.current;
      if (!player) return;
      void player.pauseAsync().catch(() => {});
      void player.unloadAsync().catch(() => {});
    };
  }, []);

  const openListing = () => {
    const id = String(item.id);
    if (!id || id === "undefined" || id === "null") return;
    router.push({ pathname: "/listing/[id]", params: { id } });
  };

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        {
          width: cardWidth,
          marginBottom: HOME_METRICS.rowGap / 2,
          borderRadius: HOME_METRICS.cardRadius,
        },
        item.isBoosted === true && {
          borderColor: "#F97316",
          borderWidth: 1,
        },
        priceOnly && { borderWidth: 0, borderRadius: 0, marginBottom: 0 },
        pressed && styles.pressed,
      ]}
      onPress={openListing}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      testID={`listing-card-${item.id}`}
    >
      <View style={[styles.imageContainer, { height: imageHeight }]}>
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={styles.image}
            contentFit={HOME_METRICS.objectFit}
            transition={200}
            recyclingKey={`listing-${item.id}`}
          />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Feather name="image" size={28} color="#94a3b8" />
          </View>
        )}
        {mountPlayer ? (
          <Video
            ref={videoRef}
            source={{ uri: playableVideo! }}
            style={StyleSheet.absoluteFillObject}
            resizeMode={ResizeMode.COVER}
            isMuted={!userUnmuted}
            isLooping
            shouldPlay={shouldPlay}
            usePoster={Boolean(imageUri)}
            posterSource={imageUri ? { uri: imageUri } : undefined}
            pointerEvents="none"
            onPlaybackStatusUpdate={(st) => {
              if (!st.isLoaded) return;
              if (st.isPlaying) setIsPlaying(true);
              else if (!st.isBuffering) setIsPlaying(false);
            }}
            testID={`listing-card-${item.id}-video`}
          />
        ) : null}
        {playableVideo && !mountPlayer ? (
          <View pointerEvents="none" style={styles.videoBadge}>
            <Feather name="play" size={10} color="#FFFFFF" />
          </View>
        ) : null}
        {mountPlayer && isPlaying ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={userUnmuted ? tr("Mute video") : tr("Unmute video")}
            hitSlop={8}
            onPress={(e) => {
              e?.stopPropagation?.();
              setUserUnmuted((v) => !v);
            }}
            style={styles.muteBtn}
            testID={`listing-card-${item.id}-mute`}
          >
            <Feather
              name={userUnmuted ? "volume-2" : "volume-x"}
              size={12}
              color="#FFFFFF"
            />
          </Pressable>
        ) : null}
        {item.isBoosted === true ? (
          <View pointerEvents="none" style={styles.boostBadge}>
            <Feather name="zap" size={11} color="#FFFFFF" />
            <Text style={styles.boostText}>{t("sponsored")}</Text>
          </View>
        ) : null}
        {!priceOnly && imgCount > 1 ? (
          <View style={styles.countPill}>
            <Text style={styles.countText}>1/{imgCount}</Text>
          </View>
        ) : null}
        {!priceOnly && onFavoriteToggle ? (
          <Pressable
            style={styles.favBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={isFavorited ? tr("Remove favorite") : tr("Add favorite")}
            onPress={(e) => {
              e.stopPropagation?.();
              onFavoriteToggle(item.id, !isFavorited);
            }}
          >
            <Feather
              name="heart"
              size={16}
              color={isFavorited ? "#F97316" : "#0F172A"}
            />
          </Pressable>
        ) : null}
      </View>
      <View
        style={[
          styles.info,
          { padding: HOME_METRICS.infoPadding },
        ]}
      >
        {!priceOnly && (
          <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
        )}
        <Text style={[styles.price, priceOnly && { fontSize: 15 }]} numberOfLines={priceOnly ? 2 : 1}>
          {currency}
          {price.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </Text>
        {!priceOnly && (item.city || item.location) ? (
          <View style={styles.locRow}>
            <Feather name="map-pin" size={10} color="#94A3B8" />
            <Text style={styles.location} numberOfLines={1}>
              {item.city || item.location}
            </Text>
          </View>
        ) : null}
        {!priceOnly && item.stockQuantity != null ? (
          <Text style={styles.stock} numberOfLines={1}>
            {Number(item.stockQuantity)} available
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
  },
  pressed: { opacity: 0.92 },
  // Web: listing-card-media aspect-square + object-cover
  imageContainer: {
    width: "100%",
    backgroundColor: "#F1F5F9",
  },
  image: { width: "100%", height: "100%" },
  imagePlaceholder: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F9",
  },
  boostBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: "#F97316",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    zIndex: 5,
  },
  boostText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },
  countPill: {
    position: "absolute",
    left: 8,
    bottom: 8,
    backgroundColor: "rgba(15,23,42,0.7)",
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  countText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  favBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 6,
  },
  muteBtn: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 6,
  },
  videoBadge: {
    position: "absolute",
    right: 8,
    bottom: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(249, 115, 22, 0.92)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 5,
  },
  // Home Alibaba density — title + bold price; Add to Cart lives on PDP only
  info: { gap: 1 },
  title: { fontSize: 11, fontWeight: "500", color: "#333333", lineHeight: 14, minHeight: 28 },
  price: { fontSize: 14, fontWeight: "800", color: "#222222", marginTop: 4, lineHeight: 18 },
  locRow: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 1 },
  location: { fontSize: 9, color: "#8C8C8C", flexShrink: 1 },
  stock: { fontSize: 9, color: "#2563EB", fontWeight: "600" },
});
