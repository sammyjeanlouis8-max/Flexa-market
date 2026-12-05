import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import colors from "@/constants/colors";
import { useLanguage } from "@/context/LanguageContext";
import { setMusicChromeSuppressed } from "@/lib/musicPlayer";
import {
  deleteListingComment,
  fetchListingComments,
  postListingComment,
  type PromoComment,
} from "@/lib/videosApi";

type Props = {
  visible: boolean;
  listingId: number;
  commentCount: number;
  token?: string | null;
  currentUserId?: number | null;
  onClose: () => void;
  onCountChange?: (count: number) => void;
  onRequireAuth?: () => void;
};

export default function PromoVideoCommentsSheet({
  visible,
  listingId,
  commentCount,
  token,
  currentUserId,
  onClose,
  onCountChange,
  onRequireAuth,
}: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const [comments, setComments] = useState<PromoComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<PromoComment | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!listingId) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchListingComments(listingId, { token });
      setComments(rows.filter((c) => !c.isDeleted));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("pvLoadError"));
      setComments([]);
    } finally {
      setLoading(false);
    }
  }, [listingId, token, t]);

  useEffect(() => {
    if (visible) void load();
  }, [visible, load]);

  // Hide floating / edge music chrome so it cannot paint over this sheet (Android elevation).
  useEffect(() => {
    if (!visible) return;
    setMusicChromeSuppressed(true);
    return () => setMusicChromeSuppressed(false);
  }, [visible]);

  const send = async () => {
    const content = text.trim();
    if (!content) return;
    if (!token) {
      onRequireAuth?.();
      return;
    }
    setSending(true);
    try {
      const created = await postListingComment(listingId, content, {
        token,
        parentId: replyTo?.id ?? null,
      });
      if (replyTo) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === replyTo.id
              ? { ...c, replies: [...(c.replies || []), created] }
              : c,
          ),
        );
      } else {
        setComments((prev) => [created, ...prev]);
      }
      onCountChange?.(commentCount + 1);
      setText("");
      setReplyTo(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("pvLoadError"));
    } finally {
      setSending(false);
    }
  };

  const remove = async (comment: PromoComment) => {
    if (!token || comment.userId !== currentUserId) return;
    try {
      await deleteListingComment(comment.id, { token });
      setComments((prev) => prev.filter((c) => c.id !== comment.id));
      onCountChange?.(Math.max(0, commentCount - 1));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("pvLoadError"));
    }
  };

  const renderComment = (item: PromoComment, nested = false) => (
    <View key={item.id} style={[styles.row, nested && styles.nested]}>
      {item.userAvatar ? (
        <Image source={{ uri: item.userAvatar }} style={styles.avatar} />
      ) : (
        <View style={[styles.avatar, styles.avatarEmpty]}>
          <Feather name="user" size={14} color="#94A3B8" />
        </View>
      )}
      <View style={styles.body}>
        <Text style={styles.name}>{item.userName}</Text>
        <Text style={styles.content}>{item.content}</Text>
        <View style={styles.actions}>
          <Pressable onPress={() => setReplyTo(item)} hitSlop={8}>
            <Text style={styles.action}>{t("pvReply")}</Text>
          </Pressable>
          {currentUserId === item.userId ? (
            <Pressable onPress={() => void remove(item)} hitSlop={8}>
              <Text style={[styles.action, styles.danger]}>{t("pvDeleteComment")}</Text>
            </Pressable>
          ) : null}
        </View>
        {(item.replies || []).map((r) => renderComment(r, true))}
      </View>
    </View>
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) }]}
      >
        <View style={styles.handle} />
        <View style={styles.header}>
          <Text style={styles.title}>
            {t("pvComments")} · {commentCount}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} testID="promo-comments-close">
            <Feather name="x" size={22} color="#0F172A" />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.flexaGreen} style={{ marginTop: 24 }} />
        ) : (
          <FlatList
            data={comments}
            keyExtractor={(c) => String(c.id)}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <Text style={styles.empty}>{error || t("pvCommentsEmpty")}</Text>
            }
            renderItem={({ item }) => renderComment(item)}
          />
        )}

        {replyTo ? (
          <View style={styles.replyBar}>
            <Text style={styles.replyText} numberOfLines={1}>
              {t("pvReply")} @{replyTo.userName}
            </Text>
            <Pressable onPress={() => setReplyTo(null)}>
              <Feather name="x" size={16} color="#64748B" />
            </Pressable>
          </View>
        ) : null}

        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            placeholder={t("pvWriteComment")}
            placeholderTextColor="#94A3B8"
            multiline
            testID="promo-comment-input"
          />
          <Pressable
            style={[styles.send, (!text.trim() || sending) && styles.sendDisabled]}
            onPress={() => void send()}
            disabled={!text.trim() || sending}
            testID="promo-comment-send"
          >
            {sending ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.sendText}>{t("pvSend")}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: "72%",
    minHeight: "48%",
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#CBD5E1",
    marginTop: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  list: { paddingHorizontal: 16, paddingBottom: 16 },
  empty: { textAlign: "center", color: "#64748B", marginTop: 28, fontSize: 13 },
  row: { flexDirection: "row", gap: 10, marginBottom: 14 },
  nested: { marginLeft: 28, marginTop: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#E2E8F0" },
  avatarEmpty: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1 },
  name: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  content: { fontSize: 13, color: "#334155", marginTop: 2, lineHeight: 18 },
  actions: { flexDirection: "row", gap: 14, marginTop: 6 },
  action: { fontSize: 12, fontWeight: "700", color: colors.flexaGreen },
  danger: { color: "#DC2626" },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  replyText: { fontSize: 12, color: "#64748B", flex: 1 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#0F172A",
  },
  send: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: { opacity: 0.5 },
  sendText: { color: "#fff", fontWeight: "800", fontSize: 13 },
});
