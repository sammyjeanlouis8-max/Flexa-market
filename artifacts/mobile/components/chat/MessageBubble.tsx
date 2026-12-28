import { getVoiceDuration } from "@/lib/voiceDuration";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { ChatMessage } from "@/lib/chatApi";
import { formatMessageTime } from "@/lib/chatApi";
import {
  parseChatProductPreview,
  type ChatProductPreview,
} from "@/lib/chatProductCard";
import { digitalPaymentCanPay, parseDigitalPaymentMessage } from "@/lib/digitalPaymentMessage";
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

type Props = {
  message: ChatMessage;
  mine: boolean;
  translation?: string;
  playing?: boolean;
  playbackProgress?: number;
  playbackRate?: number;
  playbackDurationMs?: number;
  onLongPress?: () => void;
  onPressImage?: (uri: string) => void;
  onPressAudio?: () => void;
  onCycleSpeed?: () => void;
  onRetryUpload?: () => void;
  onSeekAudio?: (fraction: number) => void;
  onPressProduct?: (card: ChatProductPreview) => void;
};

/** Real ticks only: clock while optimistic; single check when persisted; double when isRead. */
function DeliveryTicks({
  mine,
  message,
  voice,
}: {
  mine: boolean;
  message: ChatMessage;
  voice?: boolean;
}) {
  if (!mine) return null;
  const sent = voice ? T.emerald : T.tickSent;
  const read = voice ? T.emerald : T.tickRead;
  const optimistic = message.id < 0;
  if (optimistic || message.uploadStatus === "uploading" || message.uploadStatus === "failed") {
    return <Feather name="clock" size={11} color={sent} style={styles.tick} />;
  }
  if (message.isRead) {
    return (
      <View style={styles.tickRow}>
        <Feather name="check" size={12} color={read} style={styles.tickOverlap} />
        <Feather name="check" size={12} color={read} style={styles.tickSecond} />
      </View>
    );
  }
  return <Feather name="check" size={12} color={sent} style={styles.tick} />;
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
  // Vertical card: full-bleed image on top with fixed aspect — avoids RN % height
  // collapse that squeezed thumbs into a thin vertical strip in chat.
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
        <View style={styles.productHero} testID={`chat-product-image-${message.id}`}>
          {card.imageUri ? (
            <Image
              source={{ uri: card.imageUri }}
              style={styles.productHeroImg}
              contentFit="cover"
              recyclingKey={card.imageUri}
            />
          ) : (
            <View style={styles.productHeroFallback}>
              <Feather name="shopping-bag" size={28} color={T.muted} />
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
  playbackDurationMs,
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
  const payment = useMemo(
    () => parseDigitalPaymentMessage(message.messageType, message.content),
    [message.messageType, message.content],
  );
  const router = useRouter();
  const time = useMemo(() => formatMessageTime(message.createdAt), [message.createdAt]);
  const progressTrackWidth = useRef(160);
  const frac = Math.max(0, Math.min(1, playbackProgress || 0));
  const [measured, setMeasured] = useState<{ uri: string; ms: number } | null>(null);
  useEffect(() => {
    if (!audio || message.durationMs || message.uploadStatus || deleted) return;
    let live = true;
    void getVoiceDuration(audio).then(ms => {
      if (live && ms > 0) setMeasured({ uri: audio, ms });
    });
    return () => { live = false; };
  }, [audio, message.durationMs, message.uploadStatus, deleted]);
  const totalMs = Math.max(0, Number(playbackDurationMs || message.durationMs || (measured?.uri === audio ? measured?.ms : 0)) || 0);
  const elapsedMs = Math.round(frac * (totalMs || 0));
  const showElapsed = Boolean(playing || frac > 0.001);
  const durationLabel = totalMs ? formatDuration(showElapsed ? elapsedMs : totalMs) : "–:–";

  const isAudio = Boolean(!deleted && (audio || message.messageType === "audio"));
  const isMediaOnly = Boolean(!deleted && (img || video) && !translation);

  const seekFromEvent = (locationX: number) => {
    if (!onSeekAudio) return;
    const w = Math.max(1, progressTrackWidth.current);
    onSeekAudio(Math.max(0, Math.min(1, locationX / w)));
  };

  if (!deleted && payment) {
    const canPay = payment.kind === "request" && digitalPaymentCanPay(payment.status) && !mine && !!payment.paymentRequestId;
    return (
      <View style={[styles.wrap, mine ? styles.mine : styles.theirs]}>
        <View style={styles.devisCard} testID={`digital-payment-${message.id}`}>
          <View style={styles.devisTop}>
            <Text style={styles.devisKicker}>{payment.kind === "receipt" ? "REÇU" : "DEVIS"}</Text>
            <Text style={styles.devisBadge}>{payment.status === "Payé" ? "Payé" : payment.status === "Partiel" ? "Partiel" : "En attente"}</Text>
          </View>
          <Text style={styles.devisTitle}>{payment.description || payment.orderLabel}</Text>
          {payment.description ? <Text style={styles.devisMeta}>{payment.orderLabel}</Text> : null}
          <Text style={styles.devisAmount}>{payment.amountLabel}</Text>
          {payment.remainingLabel ? <Text style={styles.devisMeta}>Reste à payer · {payment.remainingLabel}</Text> : null}
          {canPay ? (
            <Pressable
              style={styles.devisPay}
              onPress={() => {
                if (payment.paymentRequestId) router.push(`/services/digital/devis-pay?id=${payment.paymentRequestId}` as any);

              }}
              testID="digital-payment-pay"
            >
              <Text style={styles.devisPayText}>Payer</Text>
            </Pressable>
          ) : null}
          {payment.kind === "request" && !mine && digitalPaymentCanPay(payment.status) && !payment.paymentRequestId ? (
            <Text style={styles.devisMeta}>Demandez un nouveau devis pour payer dans l’application.</Text>
          ) : null}
          {payment.receiptUrl ? (
            <Pressable onPress={() => void Linking.openURL(payment.receiptUrl!)}>
              <Text style={styles.devisLink}>Voir le reçu Stripe</Text>
            </Pressable>
          ) : null}
          <Text style={styles.msgTime}>{time}</Text>
        </View>
      </View>
    );
  }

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
          isAudio && mine && styles.bubbleVoiceMine,
          isAudio && !mine && styles.bubbleVoiceTheirs,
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
          <View style={styles.audioBlock} testID={`chat-audio-linear-${message.id}`}>
            <Pressable
              hitSlop={7}
              testID={`chat-audio-${message.id}`}
              style={styles.playBtnEmerald}
              onPress={onPressAudio}
              accessibilityRole="button"
              accessibilityLabel={playing ? "Pause voice message" : "Play voice message"}
              disabled={message.uploadStatus === "uploading"}
            >
              {message.uploadStatus === "uploading" ? (
                <ActivityIndicator size="small" color={T.white} />
              ) : (
                <Feather name={playing ? "pause" : "play"} size={14} color={T.white} />
              )}
            </Pressable>

            <View style={styles.audioBody}>
              <Pressable
                testID={`chat-audio-seek-${message.id}`}
                style={styles.progressHit}
                onLayout={(e: LayoutChangeEvent) => {
                  progressTrackWidth.current = e.nativeEvent.layout.width;
                }}
                onPress={(e) => seekFromEvent(e.nativeEvent.locationX)}
                accessibilityRole="adjustable"
                accessibilityLabel="Seek voice message"
              >
                <View pointerEvents="none" style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${frac * 100}%` }]} />
                  {frac > 0 ? (
                    <View style={[styles.progressThumb, { left: `${Math.min(100, frac * 100)}%` }]} />
                  ) : null}
                </View>
              </Pressable>
              <View style={styles.audioMeta}>
                <Text style={styles.durationEmerald}>{durationLabel}</Text>
                {message.uploadStatus === "uploading" ? (
                  <Text style={styles.durationEmerald}>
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
                    <Feather name="refresh-cw" size={10} color={T.emerald} />
                    <Text style={styles.retryTextEmerald}>Retry</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    testID={`chat-audio-speed-${message.id}`}
                    onPress={onCycleSpeed}
                    hitSlop={8}
                    style={styles.speedChipEmerald}
                  >
                    <Text style={styles.speedTextEmerald}>{playbackRate}x</Text>
                  </Pressable>
                )}
                <Text style={styles.msgTimeVoiceCompact}>{time}</Text>
                <DeliveryTicks mine={mine} message={message} voice />
              </View>
            </View>
          </View>
        ) : (
          <Text style={[styles.msgText, mine && styles.msgTextMine]}>
            {message.content || ""}
          </Text>
        )}

        {translation ? <Text style={styles.translated}>{translation}</Text> : null}

        {!isMediaOnly && !isAudio ? (
          <View style={styles.metaRow}>
            <Text
              style={[
                styles.msgTime,
                mine && !isAudio && styles.msgTimeMine,
                isAudio && styles.msgTimeVoice,
              ]}
            >
              {time}
            </Text>
            <DeliveryTicks mine={mine} message={message} voice={isAudio} />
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
    flexDirection: "column",
    width: 268,
    maxWidth: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E2E8F0",
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  /** Fixed aspect hero — never stretch a side thumb with height:"100%". */
  productHero: {
    width: "100%",
    aspectRatio: 4 / 3,
    backgroundColor: "#F1F5F4",
    overflow: "hidden",
  },
  productHeroImg: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  productHeroFallback: {
    flex: 1,
    width: "100%",
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F1F5F4",
  },
  productBody: {
    width: "100%",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 3,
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
  devisCard: {
    width: 280,
    backgroundColor: "#fff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#E3E8E5",
    padding: 14,
    gap: 4,
  },
  devisTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  devisKicker: { fontSize: 11, fontWeight: "800", color: "#0B3D32", letterSpacing: 0.6 },
  devisBadge: { fontSize: 11, fontWeight: "800", color: "#8A5A00", backgroundColor: "#FFF6E5", overflow: "hidden", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  devisTitle: { marginTop: 8, fontSize: 16, fontWeight: "800", color: "#12201A" },
  devisMeta: { fontSize: 13, color: "#5C6762" },
  devisAmount: { marginTop: 6, fontSize: 24, fontWeight: "900", color: "#12201A" },
  devisPay: { marginTop: 10, backgroundColor: "#0B3D32", borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  devisPayText: { color: "#fff", fontWeight: "800" },
  devisLink: { marginTop: 8, color: "#0B3D32", fontWeight: "800" },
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
  msgTimeVoice: { color: T.emeraldDark },
  tick: { marginLeft: 2 },
  tickRow: { flexDirection: "row", width: 16 },
  tickOverlap: { marginRight: -6 },
  tickSecond: {},
  wrapAudio: { width: 204, maxWidth: "72%" },
  bubbleAudio: { width: "100%", paddingHorizontal: 8, paddingTop: 4, paddingBottom: 4 },
  bubbleVoiceMine: {
    backgroundColor: T.voiceBubbleMine,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.emeraldTrack,
  },
  bubbleVoiceTheirs: {
    backgroundColor: T.white,
  },
  audioBlock: { flexDirection: "row", alignItems: "center", gap: 8 },
  playBtnEmerald: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: T.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  audioBody: { flex: 1, minWidth: 0, gap: 0 },
  progressHit: {
    height: 30,
    justifyContent: "center",
    width: "100%",
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: T.emeraldTrack,
    overflow: "visible",
    position: "relative",
  },
  progressFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 2,
    backgroundColor: T.emerald,
  },
  progressThumb: {
    position: "absolute",
    top: -4,
    marginLeft: -6,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: T.white,
    borderWidth: 2,
    borderColor: T.emerald,
  },
  audioMeta: {
    flexWrap: "wrap",
    rowGap: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  msgTimeVoiceCompact: { fontSize: 10, color: T.emeraldDark, marginLeft: "auto" },
  durationEmerald: {
    fontSize: 11,
    color: T.emeraldDark,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  speedChipEmerald: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: T.emeraldTrack,
  },
  speedTextEmerald: { fontSize: 10, fontWeight: "800", color: T.emeraldDark },
  retryChip: { flexDirection: "row", alignItems: "center", gap: 4 },
  retryTextEmerald: { fontSize: 11, fontWeight: "700", color: T.emerald },
});
