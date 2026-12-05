import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ChatMessage } from "@/lib/chatApi";
import { formatMessageTime } from "@/lib/chatApi";
import { chatTheme as T } from "./chatTheme";

function mediaUri(msg: ChatMessage): string | null {
  const raw = msg.imageUrl || msg.mediaUrl;
  if (!raw) return null;
  if (raw.startsWith("http")) return raw;
  if (raw.startsWith("/")) return `https://flexamarket.com${raw}`;
  return raw;
}

type WholesaleCard = {
  kind?: string;
  title?: string;
  image?: string;
  unitPrice?: number;
  currency?: string;
  minOrderQty?: number;
  supplierName?: string;
  warehouseCity?: string;
  warehouseCountry?: string;
};

function parseWholesaleCard(content: string | null | undefined): WholesaleCard | null {
  if (!content || !content.includes("wholesale_product_card")) return null;
  try {
    const data = JSON.parse(content) as WholesaleCard;
    if (data?.kind !== "wholesale_product_card") return null;
    return data;
  } catch {
    return null;
  }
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
};

/** Real ticks only: clock while optimistic; single check when persisted; double when isRead. */
function DeliveryTicks({ mine, message }: { mine: boolean; message: ChatMessage }) {
  if (!mine) return null;
  const optimistic = message.id < 0;
  if (optimistic) {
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
}: Props) {
  const img = message.messageType === "image" ? mediaUri(message) : null;
  const video = message.messageType === "video" ? mediaUri(message) : null;
  const audio = message.messageType === "audio" ? mediaUri(message) : null;
  const deleted = message.isDeleted;
  const card = useMemo(() => parseWholesaleCard(message.content), [message.content]);

  const time = useMemo(() => formatMessageTime(message.createdAt), [message.createdAt]);

  return (
    <View style={[styles.wrap, mine ? styles.mine : styles.theirs]}>
      <Pressable
        testID={`chat-bubble-${message.id}`}
        onLongPress={onLongPress}
        delayLongPress={280}
        style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, card && styles.bubbleCard]}
      >
        {deleted ? (
          <Text style={styles.deleted}>Message deleted</Text>
        ) : card ? (
          <View style={styles.card}>
            {card.image ? (
              <Image source={{ uri: card.image }} style={styles.cardImage} contentFit="cover" />
            ) : null}
            <Text style={[styles.cardTitle, mine && styles.msgTextMine]} numberOfLines={2}>
              {card.title || "Wholesale product"}
            </Text>
            {card.unitPrice != null ? (
              <Text style={[styles.cardMeta, mine && styles.msgTextMine]}>
                {card.currency || "USD"} {Number(card.unitPrice).toFixed(2)}
                {card.minOrderQty ? ` · MOQ ${card.minOrderQty}` : ""}
              </Text>
            ) : null}
            {(card.warehouseCity || card.warehouseCountry) ? (
              <Text style={[styles.cardMeta, mine && styles.msgTimeMine]} numberOfLines={1}>
                {[card.warehouseCity, card.warehouseCountry].filter(Boolean).join(", ")}
              </Text>
            ) : null}
          </View>
        ) : img ? (
          <Pressable testID={`chat-image-${message.id}`} onPress={() => onPressImage?.(img!)}>
            <Image source={{ uri: img }} style={styles.msgImage} contentFit="cover" />
          </Pressable>
        ) : video ? (
          <Pressable testID={`chat-video-${message.id}`} onPress={() => onPressImage?.(video!)}>
            <View style={styles.videoThumb}>
              <Feather name="play-circle" size={36} color={mine ? T.white : T.orange} />
              <Text style={[styles.msgText, mine && styles.msgTextMine]}>Video</Text>
            </View>
          </Pressable>
        ) : audio ? (
          <View style={styles.audioBlock}>
            <Pressable
              testID={`chat-audio-${message.id}`}
              style={styles.audioRow}
              onPress={onPressAudio}
              accessibilityRole="button"
              accessibilityLabel={playing ? "Pause voice message" : "Play voice message"}
            >
              <View style={[styles.playBtn, !mine && styles.playBtnTheirs]}>
                <Feather
                  name={playing ? "pause" : "play"}
                  size={16}
                  color={mine ? T.orange : T.white}
                />
              </View>
              <View style={styles.waveTrack}>
                <View
                  style={[
                    styles.waveFill,
                    {
                      width: `${Math.max(4, Math.min(100, playbackProgress * 100))}%`,
                      backgroundColor: mine ? "rgba(255,255,255,0.9)" : T.orange,
                    },
                  ]}
                />
              </View>
            </Pressable>
            <Pressable
              testID={`chat-audio-speed-${message.id}`}
              onPress={onCycleSpeed}
              hitSlop={6}
              style={styles.speedChip}
            >
              <Text style={[styles.speedText, mine && styles.speedTextMine]}>{playbackRate}x</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={[styles.msgText, mine && styles.msgTextMine]}>
            {message.content || ""}
          </Text>
        )}

        {translation ? <Text style={styles.translated}>{translation}</Text> : null}

        <View style={styles.metaRow}>
          <Text style={[styles.msgTime, mine && styles.msgTimeMine]}>{time}</Text>
          <DeliveryTicks mine={mine} message={message} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 3, maxWidth: "82%" },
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
  bubbleCard: { paddingHorizontal: 8, paddingTop: 8, maxWidth: 260 },
  card: { gap: 6, minWidth: 200 },
  cardImage: { width: "100%", height: 132, borderRadius: 12 },
  cardTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  cardMeta: { fontSize: 12, color: T.muted, fontWeight: "600" },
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
  msgImage: { width: 220, height: 220, borderRadius: 12 },
  videoThumb: {
    width: 180,
    height: 120,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(15,23,42,0.08)",
  },
  audioBlock: { minWidth: 168, gap: 4 },
  audioRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  playBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  playBtnTheirs: { backgroundColor: T.orange },
  waveTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(15,23,42,0.12)",
    overflow: "hidden",
  },
  waveFill: { height: "100%", borderRadius: 2 },
  speedChip: { alignSelf: "flex-end", paddingHorizontal: 4, paddingVertical: 1 },
  speedText: { fontSize: 11, fontWeight: "700", color: T.muted },
  speedTextMine: { color: "rgba(255,255,255,0.9)" },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 3,
  },
  msgTime: { fontSize: 10, color: T.muted },
  msgTimeMine: { color: "rgba(255,255,255,0.82)" },
  tick: { marginLeft: 1 },
  tickRow: { flexDirection: "row", width: 16, marginLeft: 1 },
  tickOverlap: { marginRight: -6 },
  tickSecond: {},
});
