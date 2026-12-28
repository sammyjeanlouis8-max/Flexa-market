import { Feather } from "@expo/vector-icons";
import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { classifyVoiceDrag, voiceReleaseAction } from "@/lib/voiceGesture";
import { useLanguage } from "@/context/LanguageContext";
import { chatTheme as T } from "./chatTheme";

type Props = {
  draft: string;
  onChangeDraft: (text: string) => void;
  onSend: () => void;
  onOpenGallery: () => void;
  onOpenCamera: () => void;
  /** Tap mic to start recording (dedicated recording UI replaces composer). */
  onMicPress?: () => void;
  onMicRelease?: () => void;
  onMicCancel?: () => void;
  onMicLock?: () => void;
  onMicStop?: () => void;
  recordingContent?: React.ReactNode;
  recordLocked?: boolean;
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
  onMicPress,
  onMicRelease, onMicCancel, onMicLock, onMicStop, recordingContent, recordLocked,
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
  const { t } = useLanguage();
  const effectivePlaceholder = placeholder ?? (t("chat_typeMessage") || "Type a message");
  const [attachOpen, setAttachOpen] = useState(false);
  const hasText = draft.trim().length > 0;
  const showSend = !recording && (hasText || !voiceAllowed);
  // Keep this responder mounted when the composer changes to the recording state.
  const gesture = useRef({ onMicPress, onMicRelease, onMicCancel, onMicLock, onMicStop, recording, recordLocked, sending, voiceAllowed });
  gesture.current = { onMicPress, onMicRelease, onMicCancel, onMicLock, onMicStop, recording, recordLocked, sending, voiceAllowed };
  const startedAt = useRef(0);
  const settled = useRef(false);
  const micPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !gesture.current.sending && !!gesture.current.onMicPress && gesture.current.voiceAllowed,
    onPanResponderGrant: () => {
      settled.current = false;
      startedAt.current = Date.now();
      if (gesture.current.recording) {
        settled.current = true;
        gesture.current.onMicStop?.();
      } else gesture.current.onMicPress?.();
    },
    onPanResponderMove: (_, g) => {
      if (settled.current) return;
      const action = classifyVoiceDrag(g.dx, g.dy);
      if (action === "cancel") {
        settled.current = true;
        gesture.current.onMicCancel?.();
      } else if (action === "lock") {
        settled.current = true;
        gesture.current.onMicLock?.();
      }
    },
    onPanResponderRelease: () => {
      if (settled.current) return;
      settled.current = true;
      // A quick tap offers hands-free recording; a held mic sends on release.
      if (voiceReleaseAction(Date.now() - startedAt.current) === "lock") gesture.current.onMicLock?.();
      else gesture.current.onMicRelease?.();
    },
    onPanResponderTerminate: () => {
      if (!settled.current) gesture.current.onMicCancel?.();
      settled.current = true;
    },
    onPanResponderTerminationRequest: () => false,
  }), []);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]}>
      {replyPreview && !recording ? (
        <View style={styles.replyBar}>
          <View style={styles.replyAccent} />
          <Text style={styles.replyText} numberOfLines={2}>
            {replyPreview}
          </Text>
          <Pressable testID="chat-reply-cancel" onPress={onCancelReply} hitSlop={8}>
            <Feather name="x" size={16} color={T.muted} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.row}>
        {recording ? recordingContent : <>
        <Pressable
          testID="chat-attach-plus"
          accessibilityRole="button"
          accessibilityLabel="Attachments"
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
            accessibilityLabel="Photo library"
            style={styles.galleryInInput}
            onPress={onOpenGallery}
            disabled={sending || recording}
          >
            <Feather name="image" size={20} color={T.orange} />
          </Pressable>
        </View>

        </>}
        {showSend ? (
          <Pressable
            testID={sendTestID}
            accessibilityRole="button"
            accessibilityLabel="Send message"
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
            {...micPan.panHandlers}
            testID={recording ? "chat-voice-stop" : "chat-voice-record"}
            accessible
            accessibilityRole="button"
            accessibilityLabel={recording ? "Stop and preview recording" : "Record voice message"}
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={() => recording ? onMicStop?.() : onMicPress?.()}
            accessibilityState={{ disabled: Boolean(sending) }}
            style={[styles.sendBtn, recording && { backgroundColor: T.emerald }]}
          >
            <Feather name={recording ? "square" : "mic"} size={18} color="#fff" />
          </View>
        )}
      </View>

      <Modal visible={attachOpen} transparent animationType="fade" onRequestClose={() => setAttachOpen(false)}>
        <Pressable testID="chat-attach-backdrop" style={styles.sheetBackdrop} onPress={() => setAttachOpen(false)}>
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Attach</Text>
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
              <Text style={styles.sheetLabel}>Camera</Text>
            </Pressable>
            <Pressable
              testID="chat-attach-cancel"
              style={styles.sheetCancel}
              onPress={() => setAttachOpen(false)}
            >
              <Text style={styles.sheetCancelText}>Cancel</Text>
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
