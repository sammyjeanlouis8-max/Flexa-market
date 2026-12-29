import { Image } from "expo-image";
import { Audio, ResizeMode, Video } from "expo-av";
import React, { useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLanguage } from "@/context/LanguageContext";
import { useScreenText } from "@/hooks/useScreenText";

export type HomeProductProps = {
  imageUrl: string;
  moreImages?: string[];
  city?: string | null;
  formattedPrice: string;
  title: string;
  /** Seller-uploaded product video — muted loop while the tile is on screen. */
  videoUrl?: string | null;
  /** True when this tile is the single eligible autoplay target (≥60% visible). */
  videoActive?: boolean;
  /** Fixed tile width for the main home grid. Omit to fill a flex parent (promo row). */
  width?: number;
  onOpen: () => void;
  sponsored?: boolean;
  /** Hide price row — keep image-only 3:4 for promo strip parity with video cells. */
  imageOnly?: boolean;
  /** Optional three-dot recommendation menu (favorites / not interested / why…). */
  onMenuPress?: () => void;
  testID?: string;
};

/**
 * Home-only product tile: image (3:4) + price.
 * TikTok Shop style: mount at most one expo-av player (the active tile),
 * muted loop, unload when scrolled away — avoids Android decoder crashes.
 */
export function HomeProductCard({
  imageUrl, moreImages, city,
  formattedPrice,
  title,
  videoUrl = null,
  videoActive = false,
  width,
  onOpen,
  sponsored = false,
  imageOnly = false,
  onMenuPress,
  testID,
}: HomeProductProps) {
  const tr = useScreenText();
  const { t } = useLanguage();
  const [failed, setFailed] = useState<string[]>([]);
  const uri = [imageUrl, ...(moreImages ?? [])].find(url => url && !failed.includes(url));
  const playableVideo = videoUrl?.trim() || undefined;
  const videoRef = useRef<Video>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  const [userUnmuted, setUserUnmuted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  /** Only mount the native player for the single active tile. */
  const mountPlayer = Boolean(playableVideo) && videoActive;
  const shouldPlay = mountPlayer && appActive;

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

  // Soften unmute without fighting shouldPlay (single control path).
  useEffect(() => {
    const player = videoRef.current;
    if (!player || !mountPlayer) return;
    void player.setIsMutedAsync(!userUnmuted).catch(() => {});
  }, [userUnmuted, mountPlayer]);

  // iOS silent switch must not block muted TikTok Shop loops.
  useEffect(() => {
    if (!shouldPlay) return;
    void Audio.setAudioModeAsync({ playsInSilentModeIOS: true }).catch(() => {});
  }, [shouldPlay]);

  // Unload native decoder when this tile is no longer the active autoplay target.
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

  if (!uri) return null;
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${formattedPrice}`}
      style={[styles.card, width != null ? { width } : styles.cardFill]}
      testID={testID}
      accessibilityHint={playableVideo ? "product-video" : undefined}
    >
      <View style={styles.imageContainer}>
        {uri ? (
          <Image
            onError={() => setFailed(previous => [...previous, uri])}
            recyclingKey={uri}
            source={{ uri }}
            style={styles.image}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={150}
          />
        ) : (
          <View style={styles.fallback}>
            <Feather name="image" size={28} color="#94a3b8" />
          </View>
        )}
        {mountPlayer ? (
          <Video
            ref={videoRef}
            source={{ uri: playableVideo! }}
            style={styles.video}
            resizeMode={ResizeMode.COVER}
            isMuted={!userUnmuted}
            isLooping
            shouldPlay={shouldPlay}
            usePoster={Boolean(uri)}
            posterSource={uri ? { uri } : undefined}
            posterStyle={styles.image}
            pointerEvents="none"
            onPlaybackStatusUpdate={(st) => {
              if (!st.isLoaded) return;
              // Prefer loaded+playing; ignore buffering flips that would thrash mute chip.
              if (st.isPlaying) setIsPlaying(true);
              else if (!st.isBuffering) setIsPlaying(false);
            }}
            testID={testID ? `${testID}-video` : "home-product-video"}
          />
        ) : null}
        {playableVideo && !mountPlayer ? (
          <View pointerEvents="none" style={styles.videoBadge} testID={testID ? `${testID}-video-badge` : "home-product-video-badge"}>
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
            testID={testID ? `${testID}-mute` : "home-product-video-mute"}
          >
            <Feather
              name={userUnmuted ? "volume-2" : "volume-x"}
              size={12}
              color="#FFFFFF"
            />
          </Pressable>
        ) : null}
        {sponsored ? (
          <View pointerEvents="none" style={styles.boostBadge}>
            <Feather name="zap" size={10} color="#FFFFFF" />
            <Text style={styles.boostText}>{t("sponsored")}</Text>
          </View>
        ) : null}
        {onMenuPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("market_whyThisProduct") || "More"}
            hitSlop={8}
            onPress={(e) => {
              e?.stopPropagation?.();
              onMenuPress();
            }}
            style={styles.menuBtn}
            testID={testID ? `${testID}-menu` : undefined}
          >
            <Feather name="more-vertical" size={16} color="#FFFFFF" />
          </Pressable>
        ) : null}
      </View>
      {imageOnly ? null : (
        <View>
        <Text numberOfLines={2} style={{ paddingHorizontal: 5, color: "#334155" }}>{title}</Text>
        {city ? <Text numberOfLines={1} style={{ paddingHorizontal: 5, color: "#475569" }}>{city}</Text> : null}
        <Text style={styles.price} numberOfLines={2}>
          {formattedPrice}
        </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 0,
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    overflow: "hidden",
  },
  cardFill: {
    width: "100%",
    alignSelf: "stretch",
  },
  imageContainer: {
    width: "100%",
    aspectRatio: 3 / 4,
    backgroundColor: "#F7F7F7",
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  video: {
    ...StyleSheet.absoluteFillObject,
  },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 80,
  },
  price: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111111",
    paddingHorizontal: 5,
    paddingVertical: 7,
    lineHeight: 20,
  },
  boostBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(249, 115, 22, 0.92)",
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  boostText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },
  menuBtn: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  muteBtn: {
    position: "absolute",
    right: 6,
    bottom: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
  videoBadge: {
    position: "absolute",
    right: 6,
    bottom: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(249, 115, 22, 0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
});

export default HomeProductCard;
