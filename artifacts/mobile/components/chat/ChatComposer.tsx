import { Feather } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { chatTheme as T } from "./chatTheme";

type Props = {
  draft: string;
  onChangeDraft: (text: string) => void;
  onSend: () => void;
  onOpenGallery: () => void;
  onOpenCamera: () => void;
  onMicPressIn?: () => void;
  onMicPressOut?: () => void;
  onMicPress?: () => void;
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
 * WhatsApp-inspired composer: [+] [input] [gallery] [mic|send]
 * Mic and Send never show simultaneously. One gallery shortcut only.
 */
export function ChatComposer({
  draft,
  onChangeDraft,
  onSend,
  onOpenGallery,
  onOpenCamera,
  onMicPressIn,
  onMicPressOut,
  onMicPress,
  sending,
  recording,
  voiceAllowed = true,
  bottomInset = 0,
  placeholder = "Message",
  replyPreview,
  onCancelReply,
  galleryTestID = "chat-gallery",
  sendTestID = "chat-send",
}: Props) {
  const [attachOpen, setAttachOpen] = useState(false);
  const hasText = draft.trim().length > 0;
  const showSend = hasText || !voiceAllowed;
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!recording) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.12, duration: 420, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 420, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [recording, pulse]);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, 8) }]}>
      {replyPreview ? (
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
        <Pressable
          testID="chat-attach-plus"
          accessibilityRole="button"
          accessibilityLabel="Attachments"
          style={styles.roundBtn}
          onPress={() => setAttachOpen(true)}
          disabled={sending || recording}
        >
          <Feather name="plus" size={22} color={T.ink} />
        </Pressable>

        <TextInput
          testID="chat-input"
          style={styles.input}
          value={draft}
          onChangeText={onChangeDraft}
          placeholder={recording ? "Recording…" : placeholder}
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
          style={styles.roundBtn}
          onPress={onOpenGallery}
          disabled={sending || recording}
        >
          <Feather name="image" size={20} color={T.ink} />
        </Pressable>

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
          <Animated.View style={{ transform: [{ scale: recording ? pulse : 1 }] }}>
            <Pressable
              testID="chat-voice-record"
              accessibilityRole="button"
              accessibilityLabel={recording ? "Release to send voice message" : "Hold to record voice message"}
              style={[styles.sendBtn, recording && styles.micRecording]}
              onPress={onMicPress}
              onPressIn={onMicPressIn}
              onPressOut={onMicPressOut}
              disabled={sending}
            >
              <Feather name={recording ? "mic" : "mic"} size={18} color="#fff" />
            </Pressable>
          </Animated.View>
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
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: T.inputBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginBottom: 1,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.inputBg,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    color: T.ink,
    fontSize: 15,
    lineHeight: 20,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: T.orange,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 1,
  },
  sendDisabled: { backgroundColor: "#FDBA74" },
  micRecording: { backgroundColor: T.danger },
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
