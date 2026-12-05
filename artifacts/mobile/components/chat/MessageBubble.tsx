import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useMemo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { ChatMessage } from "@/lib/chatApi";
import { formatMessageTime } from "@/lib/chatApi";
import {
  parseChatProductPreview,
  type ChatProductPreview,
} from "@/lib/chatProductCard";
import { resolveMediaUrl } from "@/lib/mediaUrl";
import { chatTheme as T } from "./chatTheme";

function mediaUri(msg: ChatMessage): string | null {
  const raw = msg.imageUrl || msg.mediaUrl || msg.localUri;
  if (!raw) return null;
  return resolveMediaUrl(raw) || raw;
}

function formatDuration(ms?: number) {
  if (!ms || ms < 0) return "0:00";
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function synthWave(seed: number, count = 22): number[] {
  return Array.from({ length: count }, (_, i) => {
    const v = Math.abs(Math.sin((seed + i * 17) * 0.37));
    return 0.2 + v * 0.75;
  });
}

type Props = {
  message: ChatMessage;
  mine: boolean;
  translation?: string;
  playing?: boolean;
  playbackProgress?: number;
  playbackRate?: number;
  onLongPress?: () => void;
  onPressImage?: (uri: string) => void;
  onPressAudio?: () => void;
  onCycleSpeed?: () => void;
  onRetryUpload?: () => void;
  onSeekAudio?: (fraction: number) => void;
  onPressProduct?: (card: ChatProductPreview) => void;
};

/** Real ticks only: clock while optimistic; single check when persisted; double when isRead. */
function DeliveryTicks({ mine, message }: { mine: boolean; message: ChatMessage }) {
  if (!mine) return null;
  const optimistic = message.id < 0;
  if (optimistic || message.uploadStatus === "uploading" || message.uploadStatus === "failed") {
    return <Feather name="clock" size={11} color={T.tickSent} style={styles.tick} />;
  }
  if (message.isRead) {
    return (
      <View style={styles.tickRow}>
        <Feather name="check" size={12} color={T.tickRead} style={styles.tickOverlap} />
        <Feather name="check" size={12} color={T.tickRead} style={styles.tickSecond} />
      </View>
    );
  }
  return <Feather name="check" size={12} color={T.tickSent} style={styles.tick} />;
}

function ProductPreviewCard({
  card,
  mine,
  time,
  message,
  onPress,
  onLongPress,
}: {
  card: ChatProductPreview;
  mine: boolean;
  time: string;
  message: ChatMessage;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  return (
    <View style={[styles.wrap, mine ? styles.mine : styles.theirs, styles.wrapCard]}>
      <Pressable
        testID={`chat-product-card-${message.id}`}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={280}
        style={styles.productCard}
        accessibilityRole="button"
        accessibilityLabel={`${card.eyebrow}: ${card.title}`}
      >
        <View style={styles.productThumb}>
          {card.imageUri ? (
            <Image source={{ uri: card.imageUri }} style={styles.productThumbImg} contentFit="cover" />
          ) : (
            <View style={styles.productThumbFallback}>
              <Feather name="shopping-bag" size={18} color={T.muted} />
            </View>
          )}
        </View>
        <View style={styles.productBody}>
          <Text style={styles.productEyebrow} numberOfLines={1}>
            {card.eyebrow}
          </Text>
          <Text style={styles.productTitle} numberOfLines={2}>
            {card.title}
          </Text>
          {card.priceLabel ? (
            <Text style={styles.productPrice} numberOfLines={1}>
              {card.priceLabel}
            </Text>
          ) : null}
          {card.metaLabel ? (
            <Text style={styles.productMeta} numberOfLines={1}>
              {card.metaLabel}
            </Text>
          ) : null}
          <View style={styles.metaRow}>
            <Text style={styles.msgTime}>{time}</Text>
            <DeliveryTicks mine={mine} message={message} />
          </View>
        </View>
      </Pressable>
    </View>
  );
}

export function MessageBubble({
  message,
  mine,
  translation,
  playing,
  playbackProgress = 0,
  playbackRate = 1,
  onLongPress,
  onPressImage,
  onPressAudio,
  onCycleSpeed,
  onRetryUpload,
  onSeekAudio,
  onPressProduct,
}: Props) {
  const img = message.messageType === "image" ? mediaUri(message) : null;
  const video = message.messageType === "video" ? mediaUri(message) : null;
  const audio =
    message.messageType === "audio" || message.uploadStatus
      ? mediaUri(message)
      : null;
  const deleted = message.isDeleted;
  const card = useMemo(() => parseChatProductPreview(message.content), [message.content]);
  const time = useMemo(() => formatMessageTime(message.createdAt), [message.createdAt]);
  const bars = useMemo(() => {
    const target = 16;
    if (message.waveform && message.waveform.length > 0) {
      const step = Math.max(1, Math.floor(message.waveform.length / target));
      return Array.from(
        { length: target },
        (_, i) => message.waveform![Math.min(message.waveform!.length - 1, i * step)] ?? 0.25,
      );
    }
    return synthWave(Math.abs(message.id) || 1, target);
  }, [message.waveform, message.id]);

  const isAudio = Boolean(audio || message.messageType === "audio");
  const isMediaOnly = Boolean(!deleted && (img || video) && !translation);

  if (!deleted && card) {
    return (
      <ProductPreviewCard
        card={card}
        mine={mine}
        time={time}
        message={message}
        onLongPress={onLongPress}
        onPress={() => onPressProduct?.(card)}
      />
    );
  }

  return (
    <View style={[styles.wrap, mine ? styles.mine : styles.theirs, isAudio && styles.wrapAudio]}>
      <Pressable
        testID={`chat-bubble-${message.id}`}
        onLongPress={onLongPress}
        delayLongPress={280}
        style={[
          styles.bubble,
          mine ? styles.bubbleMine : styles.bubbleTheirs,
          isAudio && styles.bubbleAudio,
          // Image/video: no orange/white padded frame — media fills the bubble edge-to-edge.
          isMediaOnly && styles.bubbleMedia,
          isMediaOnly && mine && styles.bubbleMediaMine,
          isMediaOnly && !mine && styles.bubbleMediaTheirs,
        ]}
      >
        {deleted ? (
          <Text style={styles.deleted}>Message deleted</Text>
        ) : img ? (
          <Pressable
            testID={`chat-image-${message.id}`}
            onPress={() => onPressImage?.(img!)}
            style={styles.msgImagePress}
          >
            <Image source={{ uri: img }} style={styles.msgImage} contentFit="cover" />
            <View style={styles.mediaMetaOverlay} pointerEvents="none">
              <Text style={styles.msgTimeMedia}>{time}</Text>
              <DeliveryTicks mine={mine} message={message} />
            </View>
          </Pressable>
        ) : video ? (
          <Pressable
            testID={`chat-video-${message.id}`}
            onPress={() => onPressImage?.(video!)}
            style={styles.msgImagePress}
          >
            <View style={styles.videoThumb}>
              <Feather name="play-circle" size={36} color={T.white} />
              <Text style={[styles.msgText, styles.msgTextMine]}>Video</Text>
            </View>
            <View style={styles.mediaMetaOverlay} pointerEvents="none">
              <Text style={styles.msgTimeMedia}>{time}</Text>
              <DeliveryTicks mine={mine} message={message} />
            </View>
          </Pressable>
        ) : isAudio ? (
          <View style={styles.audioBlock}>
            <Pressable
              testID={`chat-audio-${message.id}`}
              style={[styles.playBtn, !mine && styles.playBtnTheirs]}
              onPress={onPressAudio}
              accessibilityRole="button"
              accessibilityLabel={playing ? "Pause voice message" : "Play voice message"}
              disabled={message.uploadStatus === "uploading"}
            >
              {message.uploadStatus === "uploading" ? (
                <ActivityIndicator size="small" color={mine ? T.orange : T.white} />
              ) : (
                <Feather
                  name={playing ? "pause" : "play"}
                  size={13}
                  color={mine ? T.orange : T.white}
                />
              )}
            </Pressable>

            <View style={styles.audioBody}>
              <Pressable
                style={styles.wave}
                onPress={(e) => {
                  if (!onSeekAudio) return;
                  const { locationX } = e.nativeEvent;
                  onSeekAudio(Math.max(0, Math.min(1, locationX / 112)));
                }}
              >
                {bars.map((level, i) => {
                  const filled = i / bars.length <= playbackProgress;
                  return (
                    <View
                      key={i}
                      style={[
                        styles.barSeg,
                        {
                          height: Math.max(3, Math.round(3 + level * 11)),
                          backgroundColor: mine
                            ? filled
                              ? "#FFFFFF"
                              : "rgba(255,255,255,0.4)"
                            : filled
                              ? T.orange
                              : "rgba(15,23,42,0.2)",
                        },
                      ]}
                    />
                  );
                })}
              </Pressable>
              <View style={styles.audioMeta}>
                <Text style={[styles.duration, mine && styles.durationMine]}>
                  {formatDuration(message.durationMs)}
                </Text>
                {message.uploadStatus === "uploading" ? (
                  <Text style={[styles.duration, mine && styles.durationMine]}>
                    {Math.round(message.uploadProgress || 0)}%
                  </Text>
                ) : null}
                {message.uploadStatus === "failed" && onRetryUpload ? (
                  <Pressable
                    testID={`chat-audio-retry-${message.id}`}
                    onPress={onRetryUpload}
                    style={styles.retryChip}
                    hitSlop={6}
                  >
                    <Feather name="refresh-cw" size={10} color={mine ? T.white : T.orange} />
                    <Text style={[styles.retryText, mine && styles.durationMine]}>Retry</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    testID={`chat-audio-speed-${message.id}`}
                    onPress={onCycleSpeed}
                    hitSlop={8}
                    style={styles.speedChip}
                  >
                    <Text style={[styles.speedText, mine && styles.speedTextMine]}>{playbackRate}x</Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>
        ) : (
          <Text style={[styles.msgText, mine && styles.msgTextMine]}>
            {message.content || ""}
          </Text>
        )}

        {translation ? <Text style={styles.translated}>{translation}</Text> : null}

        {!isMediaOnly ? (
          <View style={styles.metaRow}>
            <Text style={[styles.msgTime, mine && styles.msgTimeMine]}>{time}</Text>
            <DeliveryTicks mine={mine} message={message} />
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 3, maxWidth: "82%" },
  wrapCard: { maxWidth: "92%" },
  mine: { alignSelf: "flex-end" },
  theirs: { alignSelf: "flex-start" },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 5,
  },
  bubbleMine: {
    backgroundColor: T.bubbleMine,
    borderBottomRightRadius: 5,
  },
  bubbleTheirs: {
    backgroundColor: T.bubbleTheirs,
    borderBottomLeftRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  /** No colored frame around photos — WhatsApp-style edge-to-edge media. */
  bubbleMedia: {
    paddingHorizontal: 0,
    paddingTop: 0,
    paddingBottom: 0,
    overflow: "hidden",
    backgroundColor: "transparent",
    borderWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
  },
  bubbleMediaMine: {
    backgroundColor: "transparent",
    borderBottomRightRadius: 5,
  },
  bubbleMediaTheirs: {
    backgroundColor: "transparent",
    borderBottomLeftRadius: 5,
  },
  msgImagePress: {
    position: "relative",
    borderRadius: 14,
    overflow: "hidden",
  },
  mediaMetaOverlay: {
    position: "absolute",
    right: 8,
    bottom: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  msgTimeMedia: {
    fontSize: 10,
    color: "rgba(255,255,255,0.92)",
    fontWeight: "700",
  },
  productCard: {
    flexDirection: "row",
    alignItems: "stretch",
    maxWidth: 320,
    minWidth: 240,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    borderLeftWidth: 3,
    borderLeftColor: T.orange,
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  productThumb: {
    width: 72,
    alignSelf: "stretch",
    backgroundColor: "#F1F5F4",
  },
  productThumbImg: { width: "100%", height: "100%", minHeight: 72 },
  productThumbFallback: {
    flex: 1,
    minHeight: 72,
    alignItems: "center",
    justifyContent: "center",
  },
  productBody: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  productEyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: "#146C43",
  },
  productTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: T.ink,
    lineHeight: 18,
  },
  productPrice: {
    fontSize: 13,
    fontWeight: "800",
    color: T.orange,
    marginTop: 2,
  },
  productMeta: {
    fontSize: 11,
    fontWeight: "600",
    color: T.muted,
  },
  msgText: { color: T.ink, fontSize: 15, lineHeight: 21 },
  msgTextMine: { color: T.white },
  deleted: { color: T.muted, fontStyle: "italic", fontSize: 13 },
  translated: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(148,163,184,0.45)",
    fontSize: 13,
    color: "#334155",
    fontStyle: "italic",
  },
  msgImage: { width: 220, height: 220, borderRadius: 0 },
  videoThumb: {
    width: 220,
    height: 160,
    borderRadius: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(15,23,42,0.72)",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 4,
  },
  msgTime: { fontSize: 10, color: T.muted, fontWeight: "600" },
  msgTimeMine: { color: "rgba(255,255,255,0.75)" },
  tick: { marginLeft: 2 },
  tickRow: { flexDirection: "row", width: 16 },
  tickOverlap: { marginRight: -6 },
  tickSecond: {},
  wrapAudio: { maxWidth: "78%" },
  bubbleAudio: { minWidth: 200, paddingRight: 10 },
  audioBlock: { flexDirection: "row", alignItems: "center", gap: 8 },
  playBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  playBtnTheirs: { backgroundColor: T.orange },
  audioBody: { flex: 1, minWidth: 0, gap: 4 },
  wave: { flexDirection: "row", alignItems: "flex-end", height: 16, gap: 2, width: 112 },
  barSeg: { width: 3, borderRadius: 2 },
  audioMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  duration: { fontSize: 11, color: T.muted, fontWeight: "700" },
  durationMine: { color: "rgba(255,255,255,0.85)" },
  speedChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(15,23,42,0.06)",
  },
  speedText: { fontSize: 10, fontWeight: "800", color: T.ink },
  speedTextMine: { color: T.white },
  retryChip: { flexDirection: "row", alignItems: "center", gap: 4 },
  retryText: { fontSize: 11, fontWeight: "700", color: T.orange },
});
