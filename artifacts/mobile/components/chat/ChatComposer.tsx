import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { resolveVoiceDrag, VOICE_SLIDE_LOCK_PX } from "@/lib/voiceGesture";
import { VoiceRecordingOverlay } from "./VoiceRecordingOverlay";
import { chatTheme as T } from "./chatTheme";
import { useScreenText } from "@/hooks/useScreenText";

type Props = {
  draft: string;
  onChangeDraft: (text: string) => void;
  onSend: () => void;
  onOpenGallery: () => void;
  onOpenCamera: () => void;
  /** Hold mic to record; release sends. */
  onMicPressIn?: () => void;
  onMicPressOut?: () => void;
  /** Screen-reader activation starts a locked recording. */
  onMicAccessibleStart?: () => void;
  onCancelRecording?: () => void;
  onLockRecording?: () => void;
  recordMs?: number;
  voiceHint?: string | null;
  sending?: boolean;
  recording?: boolean;
  voiceAllowed?: boolean;
  bottomInset?: number;
  placeholder?: string;
  replyPreview?: string | null;
  onCancelReply?: () => void;
  /** Optional overrides for FINAL QA catalog auto-ids from main. */
  galleryTestID?: string;
  sendTestID?: string;
};

/**
 * Reference composer: [+] [input + gallery] [mic|send]
 * Mic and Send never show simultaneously. Attachment menu has Camera only (no gallery duplicate).
 */
export function ChatComposer({
  draft,
  onChangeDraft,
  onSend,
  onOpenGallery,
  onOpenCamera,
  onMicPressIn,
  onMicPressOut,
  onMicAccessibleStart,
  onCancelRecording,
  onLockRecording,
  recordMs = 0,
  voiceHint,
  sending,
  recording,
  voiceAllowed = true,
  bottomInset = 0,
  placeholder,
  replyPreview,
  onCancelReply,
  galleryTestID = "chat-gallery",
  sendTestID = "chat-send",
}: Props) {
  const tr = useScreenText();
  const { t } = useLanguage();
  const effectivePlaceholder = placeholder ?? (t("chat_typeMessage") || "Type a message");
  const [attachOpen, setAttachOpen] = useState(false);
  const hasText = draft.trim().length > 0;
  const showSend = hasText || !voiceAllowed;
  const holdRecording = Boolean(recording);
  const dragX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const handlers = useRef({ onMicPressIn, onMicPressOut, onCancelRecording, onLockRecording, sending });
  handlers.current = { onMicPressIn, onMicPressOut, onCancelRecording, onLockRecording, sending };
  const gesture = useRef({ active: false, settled: false });

  // One responder owns the whole press so sliding off the mic never releases it.
  const micPan = useMemo(() => {
    const reset = () => {
      gesture.current = { active: false, settled: false };
      dragX.setValue(0);
      dragY.setValue(0);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !handlers.current.sending,
      onMoveShouldSetPanResponder: () => gesture.current.active,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        reset();
        gesture.current.active = true;
        handlers.current.onMicPressIn?.();
      },
      onPanResponderMove: (_, g) => {
        if (!gesture.current.active || gesture.current.settled) return;
        const drag = resolveVoiceDrag(g.dx, g.dy);
        dragX.setValue(drag.dx);
        dragY.setValue(drag.dy);
        if (drag.action === "none") return;
        gesture.current.settled = true;
        if (drag.action === "cancel") handlers.current.onCancelRecording?.();
        else handlers.current.onLockRecording?.();
      },
      onPanResponderRelease: () => {
        const { active, settled } = gesture.current;
        reset();
        if (active && !settled) handlers.current.onMicPressOut?.();
      },
      onPanResponderTerminate: () => {
        const { active, settled } = gesture.current;
        reset();
        if (active && !settled) handlers.current.onCancelRecording?.();
      },
    });
  }, [dragX, dragY]);

  useEffect(() => {
    if (!holdRecording) {
      dragX.setValue(0);
      dragY.setValue(0);
    }
  }, [holdRecording, dragX, dragY]);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]}>
      {replyPreview ? (
        <View style={styles.replyBar}>
          <View style={styles.replyAccent} />
          <Text style={styles.replyText} numberOfLines={2}>
            {replyPreview}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} testID="chat-reply-cancel" onPress={onCancelReply} hitSlop={8}>
            <Feather name="x" size={16} color={T.muted} />
          </Pressable>
        </View>
      ) : null}

      {voiceHint && !holdRecording ? (
        <View style={styles.hint} pointerEvents="none" testID="chat-voice-hint">
          <Text style={styles.hintText}>{voiceHint}</Text>
        </View>
      ) : null}

      {holdRecording ? (
        <Animated.View
          testID="chat-voice-lock"
          pointerEvents="none"
          style={[
            styles.lockRail,
            {
              transform: [{ translateY: dragY.interpolate({ inputRange: [-VOICE_SLIDE_LOCK_PX, 0], outputRange: [-24, 0], extrapolate: "clamp" }) }],
              opacity: dragX.interpolate({ inputRange: [-40, 0], outputRange: [0, 1], extrapolate: "clamp" }),
            },
          ]}
        >
          <Feather name="lock" size={17} color={T.muted} />
          <Feather name="chevron-up" size={18} color={T.muted} />
        </Animated.View>
      ) : null}

      <View style={styles.row}>
        {holdRecording ? (
          <VoiceRecordingOverlay
            visible
            durationMs={recordMs}
            locked={false}
            levels={[]}
            dragX={dragX}
            onCancel={() => onCancelRecording?.()}
            onStop={() => onMicPressOut?.()}
            slideLabel={t("chat_slideToCancel")}
          />
        ) : (
          <>
            <Pressable
              testID="chat-attach-plus"
              accessibilityRole="button"
              accessibilityLabel={tr("Attachments")}
              style={styles.plusBtn}
              onPress={() => setAttachOpen(true)}
              disabled={sending || recording}
            >
              <Feather name="plus" size={22} color={T.orange} />
            </Pressable>

            <View style={styles.inputShell}>
              <TextInput
                testID="chat-input"
                style={styles.input}
                value={draft}
                onChangeText={onChangeDraft}
                placeholder={effectivePlaceholder}
                placeholderTextColor="#94A3B8"
                multiline
                maxLength={4000}
                editable={!recording}
                textAlignVertical="center"
              />
              <Pressable
                testID={galleryTestID}
                accessibilityRole="button"
                accessibilityLabel={tr("Photo library")}
                style={styles.galleryInInput}
                onPress={onOpenGallery}
                disabled={sending || recording}
              >
                <Feather name="image" size={20} color={T.orange} />
              </Pressable>
            </View>
          </>
        )}

        {showSend && !holdRecording ? (
          <Pressable
            testID={sendTestID}
            accessibilityRole="button"
            accessibilityLabel={tr("Send message")}
            style={[styles.sendBtn, (!hasText || sending || recording) && styles.sendDisabled]}
            onPress={onSend}
            disabled={!hasText || sending || recording}
          >
            {sending ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Feather name="send" size={17} color="#fff" />
            )}
          </Pressable>
        ) : (
          <View
            testID="chat-voice-record"
            accessible
            accessibilityRole="button"
            accessibilityLabel={t("chat_holdToRecord")}
            accessibilityState={{ disabled: Boolean(sending) }}
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={() => onMicAccessibleStart?.()}
            style={[styles.micTarget, Platform.OS === "web" && ({ touchAction: "none", userSelect: "none" } as object)]}
            {...micPan.panHandlers}
          >
            <Animated.View
              pointerEvents="none"
              style={[
                styles.sendBtn,
                styles.micFace,
                holdRecording && styles.micHeld,
                { transform: [{ translateX: dragX }, { translateY: dragY }, { translateX: holdRecording ? -6 : 0 }, { translateY: holdRecording ? -4 : 0 }, { scale: holdRecording ? 1.35 : 1 }] },
              ]}
            >
              <Feather name="mic" size={18} color="#fff" />
            </Animated.View>
          </View>
        )}
      </View>

      <Modal visible={attachOpen} transparent animationType="fade" onRequestClose={() => setAttachOpen(false)}>
        <Pressable testID="chat-attach-backdrop" style={styles.sheetBackdrop} onPress={() => setAttachOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>{tr("Attach")}</Text>
            <Pressable
              testID="chat-attach-camera"
              style={styles.sheetRow}
              onPress={() => {
                setAttachOpen(false);
                onOpenCamera();
              }}
            >
              <View style={[styles.sheetIcon, { backgroundColor: T.orangeSoft }]}>
                <Feather name="camera" size={18} color={T.orange} />
              </View>
              <Text style={styles.sheetLabel}>{tr("Camera")}</Text>
            </Pressable>
            <Pressable
              testID="chat-attach-cancel"
              style={styles.sheetCancel}
              onPress={() => setAttachOpen(false)}
            >
              <Text style={styles.sheetCancelText}>{tr("Cancel")}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: T.composerBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: T.line,
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
    backgroundColor: T.creamDeep,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  replyAccent: {
    width: 3,
    alignSelf: "stretch",
    borderRadius: 2,
    backgroundColor: T.orange,
  },
  replyText: { flex: 1, fontSize: 13, color: T.ink },
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
  },
  plusBtn: {
    width: 48,
    height: 48,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.white,
    borderWidth: 1.5,
    borderColor: T.orange,
    marginBottom: 1,
  },
  inputShell: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    minHeight: 40,
    maxHeight: 120,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 2,
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 112,
    paddingTop: 8,
    paddingBottom: 8,
    paddingRight: 4,
    color: T.ink,
    fontSize: 15,
    lineHeight: 20,
  },
  galleryInInput: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 1,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 20,
    backgroundColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 1,
  },
  sendDisabled: { backgroundColor: "#FDBA74" },
  micTarget: { width: 48, height: 49, zIndex: 3 },
  micFace: { marginBottom: 0 },
  micHeld: { borderRadius: 24 },
  lockRail: {
    position: "absolute",
    right: 10,
    bottom: "100%",
    marginBottom: 28,
    width: 44,
    height: 104,
    borderRadius: 22,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
    zIndex: 2,
  },
  hint: {
    position: "absolute",
    right: 8,
    bottom: "100%",
    marginBottom: 8,
    maxWidth: 260,
    backgroundColor: "#1E293B",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    zIndex: 4,
  },
  hintText: { color: T.white, fontSize: 13, fontWeight: "500" },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.35)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: T.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 4,
  },
  sheetTitle: { fontSize: 13, fontWeight: "700", color: T.muted, marginBottom: 8 },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  sheetIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetLabel: { fontSize: 16, fontWeight: "600", color: T.ink },
  sheetCancel: {
    marginTop: 8,
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: T.inputBg,
  },
  sheetCancelText: { fontWeight: "700", color: T.muted },
});
