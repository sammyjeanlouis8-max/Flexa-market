import { Feather, Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useMemo, useRef } from "react";
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Linking,
  PanResponder,
  Platform,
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
import { formatVoiceDuration as formatDuration } from "@/lib/voiceGesture";
import { chatTheme as T } from "./chatTheme";
import { useScreenText } from "@/hooks/useScreenText";

function mediaUri(msg: ChatMessage): string | null {
  const raw = msg.imageUrl || msg.mediaUrl || msg.localUri;
  if (!raw) return null;
  return resolveMediaUrl(raw) || raw;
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
  onCancelUpload?: () => void;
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
  onLongPress,
  onPressImage,
  onPressAudio,
  onCycleSpeed,
  onRetryUpload,
  onCancelUpload,
  onSeekAudio,
  onPressProduct,
}: Props) {
  const tr = useScreenText();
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
  const seekRef = useRef(onSeekAudio);
  seekRef.current = onSeekAudio;
  const frac = Math.max(0, Math.min(1, playbackProgress || 0));
  const totalMs = Math.max(0, Number(message.durationMs) || 0);
  const elapsedMs = Math.round(frac * (totalMs || 0));
  const showElapsed = Boolean(playing || frac > 0.001);
  const durationLabel = formatDuration(showElapsed ? elapsedMs : totalMs);
  const uploading = message.uploadStatus === "uploading";
  const failed = message.uploadStatus === "failed" && Boolean(onRetryUpload);

  const isAudio = Boolean(audio || message.messageType === "audio");
  const isMediaOnly = Boolean(!deleted && (img || video) && !translation);

  const seekTrack = useRef<View>(null);
  const seekToPageX = (pageX: number) => {
    seekTrack.current?.measureInWindow((left, _top, width) => {
      const w = Math.max(1, width || progressTrackWidth.current);
      seekRef.current?.(Math.max(0, Math.min(1, (pageX - left) / w)));
    });
  };
  const seekPan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          Boolean(seekRef.current) && Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_, g) => seekToPageX(g.moveX),
        onPanResponderMove: (_, g) => seekToPageX(g.moveX),
      }),
    [],
  );

  if (!deleted && payment) {
    const canPay = payment.kind === "request" && digitalPaymentCanPay(payment.status) && !mine && !!payment.paymentRequestId;
    return (
      <View style={[styles.wrap, mine ? styles.mine : styles.theirs]}>
        <View style={styles.devisCard} testID={`digital-payment-${message.id}`}>
          <View style={styles.devisTop}>
            <Text style={styles.devisKicker}>{payment.kind === "receipt" ? tr("REÇU") : tr("DEVIS")}</Text>
            <Text style={styles.devisBadge}>{payment.status === "Payé" ? tr("Payé") : payment.status === "Partiel" ? tr("Partiel") : tr("En attente")}</Text>
          </View>
          <Text style={styles.devisTitle}>{payment.description || payment.orderLabel}</Text>
          {payment.description ? <Text style={styles.devisMeta}>{payment.orderLabel}</Text> : null}
          <Text style={styles.devisAmount}>{payment.amountLabel}</Text>
          {payment.remainingLabel ? <Text style={styles.devisMeta}>{tr("Reste à payer ·")} {payment.remainingLabel}</Text> : null}
          {canPay ? (
            <Pressable
              style={styles.devisPay}
              onPress={() => {
                if (payment.paymentRequestId) router.push(`/services/digital/devis-pay?id=${payment.paymentRequestId}` as any);

              }}
              testID="digital-payment-pay"
            >
              <Text style={styles.devisPayText}>{tr("Payer")}</Text>
            </Pressable>
          ) : null}
          {payment.kind === "request" && !mine && digitalPaymentCanPay(payment.status) && !payment.paymentRequestId ? (
            <Text style={styles.devisMeta}>{tr("Demandez un nouveau devis pour payer dans l’application.")}</Text>
          ) : null}
          {payment.receiptUrl ? (
            <Pressable onPress={() => void Linking.openURL(payment.receiptUrl!)}>
              <Text style={styles.devisLink}>{tr("Voir le reçu Stripe")}</Text>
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
          <Text style={styles.deleted}>{tr("Message deleted")}</Text>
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
              <Text style={[styles.msgText, styles.msgTextMine]}>{tr("Video")}</Text>
            </View>
            <View style={styles.mediaMetaOverlay} pointerEvents="none">
              <Text style={styles.msgTimeMedia}>{time}</Text>
              <DeliveryTicks mine={mine} message={message} />
            </View>
          </Pressable>
        ) : isAudio ? (
          <View style={styles.audioBlock} testID={`chat-audio-linear-${message.id}`}>
            {uploading ? (
              <Pressable
                hitSlop={7}
                testID={`chat-audio-cancel-${message.id}`}
                style={styles.uploadBtn}
                onPress={onCancelUpload}
                disabled={!onCancelUpload}
                accessibilityRole="button"
                accessibilityLabel={tr("Cancel sending voice message")}
              >
                <ActivityIndicator size="large" color={T.emerald} style={styles.uploadRing} />
                <View style={styles.uploadCore}>
                  <Feather name="x" size={10} color={T.white} />
                </View>
              </Pressable>
            ) : (
              <Pressable
                hitSlop={7}
                testID={`chat-audio-${message.id}`}
                style={styles.playBtnEmerald}
                onPress={onPressAudio}
                onLongPress={onLongPress}
                delayLongPress={280}
                accessibilityRole="button"
                accessibilityLabel={playing ? tr("Pause voice message") : tr("Play voice message")}
              >
                <Ionicons name={playing ? "pause" : "play"} size={15} color={T.white} style={playing ? undefined : styles.playIcon} />
              </Pressable>
            )}

            <View style={styles.audioBody}>
              <View style={styles.audioTop} {...(uploading ? {} : seekPan.panHandlers)}>
                <Pressable
                  ref={seekTrack}
                  testID={`chat-audio-seek-${message.id}`}
                  onPress={(e) => seekToPageX(e.nativeEvent.pageX)}
                  onLongPress={onLongPress}
                  delayLongPress={280}
                  disabled={uploading}
                  style={[styles.progressHit, Platform.OS === "web" && ({ touchAction: "pan-y" } as object)]}
                  onLayout={(e: LayoutChangeEvent) => {
                    progressTrackWidth.current = e.nativeEvent.layout.width;
                  }}
                  accessibilityRole="adjustable"
                  accessibilityLabel={tr("Seek voice message")}
                  accessibilityValue={{ min: 0, max: 100, now: Math.round(frac * 100) }}
                >
                  <View style={styles.progressTrack} pointerEvents="none">
                    <View style={[styles.progressFill, { width: `${frac * 100}%` }]} />
                    <View
                      style={[
                        styles.progressThumb,
                        { left: `${frac * 100}%` },
                        !mine && !message.isListened && !showElapsed && styles.progressThumbNew,
                      ]}
                    />
                  </View>
                </Pressable>
                {failed ? (
                  <Pressable
                    testID={`chat-audio-retry-${message.id}`}
                    onPress={onRetryUpload}
                    style={styles.retryChip}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={tr("Retry sending voice message")}
                  >
                    <Feather name="refresh-cw" size={11} color={T.danger} />
                    <Text style={styles.retryTextEmerald}>{tr("Retry")}</Text>
                  </Pressable>
                ) : showElapsed ? (
                  <Pressable
                    testID={`chat-audio-speed-${message.id}`}
                    onPress={onCycleSpeed}
                    hitSlop={8}
                    style={styles.speedChipEmerald}
                    accessibilityRole="button"
                    accessibilityLabel={tr("Playback speed")}
                  >
                    <Text style={styles.speedTextEmerald}>{playbackRate}x</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.audioMeta}>
                <Text style={styles.durationEmerald} testID={`chat-audio-duration-${message.id}`}>
                  {durationLabel}
                </Text>
                <View style={styles.audioStamp}>
                  <Text style={[styles.msgTime, styles.msgTimeVoice]} numberOfLines={1}>{time}</Text>
                  {mine && message.isListened && !message.uploadStatus ? (
                    <Ionicons name="mic" size={11} color="#0EA5E9" style={styles.tick} />
                  ) : (
                    <DeliveryTicks mine={mine} message={message} voice />
                  )}
                </View>
              </View>
            </View>
          </View>
        ) : (
          <Text style={[styles.msgText, mine && styles.msgTextMine]}>
            {message.content || ""}
          </Text>
        )}

        {translation ? <Text style={styles.translated}>{translation}</Text> : null}

        {!isMediaOnly && !(isAudio && !deleted) ? (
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
  wrapAudio: { width: 236, maxWidth: "82%" },
  bubbleAudio: { width: "100%", paddingLeft: 8, paddingRight: 10, paddingTop: 6, paddingBottom: 5 },
  bubbleVoiceMine: {
    backgroundColor: T.voiceBubbleMine,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.emeraldTrack,
  },
  bubbleVoiceTheirs: {
    backgroundColor: T.white,
  },
  audioBlock: { flexDirection: "row", alignItems: "center", gap: 9 },
  playBtnEmerald: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: T.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  playIcon: { marginLeft: 2 },
  uploadBtn: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  uploadRing: { position: "absolute", transform: [{ scale: 0.95 }] },
  uploadCore: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: T.emerald,
    alignItems: "center",
    justifyContent: "center",
  },
  audioBody: { flex: 1, minWidth: 0 },
  audioTop: { flexDirection: "row", alignItems: "center", gap: 8, height: 24 },
  progressHit: {
    flex: 1,
    minWidth: 48,
    height: 24,
    justifyContent: "center",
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
  progressThumbNew: { backgroundColor: "#10B981", borderColor: "#10B981" },
  audioMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  audioStamp: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
  durationEmerald: {
    fontSize: 10.5,
    color: T.emeraldDark,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  speedChipEmerald: {
    minWidth: 32,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.emeraldTrack,
  },
  speedTextEmerald: { fontSize: 10, fontWeight: "800", color: T.emeraldDark },
  retryChip: { flexDirection: "row", alignItems: "center", gap: 3 },
  retryTextEmerald: { fontSize: 11, fontWeight: "700", color: T.danger },
});
