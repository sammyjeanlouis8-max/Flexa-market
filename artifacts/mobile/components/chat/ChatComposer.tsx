import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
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
  const showSend = hasText || !voiceAllowed;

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
          <Pressable
            testID="chat-voice-record"
            accessibilityRole="button"
            accessibilityLabel="Record voice message"
            style={styles.sendBtn}
            onPress={onMicPress}
            disabled={sending}
          >
            <Feather name="mic" size={18} color="#fff" />
          </Pressable>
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
