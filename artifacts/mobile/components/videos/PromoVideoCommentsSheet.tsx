import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { blockUser, reportContent } from "@/lib/engagementApi";
import { setMusicChromeSuppressed } from "@/lib/musicPlayer";
import {
  deleteListingComment,
  fetchListingComments,
  postListingComment,
  type PromoComment,
} from "@/lib/videosApi";
import { useScreenText } from "@/hooks/useScreenText";

type Props = {
  visible: boolean;
  listingId: number;
  commentCount: number;
  token?: string | null;
  currentUserId?: number | null;
  onClose: () => void;
  onCountChange?: (count: number) => void;
  onRequireAuth?: () => void;
  /** `listing` = full-height PDP sheet (aligned header / centered empty / orange send). */
  variant?: "promo" | "listing";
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
  variant = "promo",
}: Props) {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const listing = variant === "listing";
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
          ) : (
            <>
            <Pressable
              testID={`promo-comment-report-${item.id}`}
              hitSlop={8}
              onPress={() => {
                if (!token) {
                  onRequireAuth?.();
                  return;
                }
                Alert.alert(t("pvReport") || "Report", t("pvReportCommentBody") || "Report this comment?", [
                  { text: t("common_cancel") || "Cancel", style: "cancel" },
                  {
                    text: t("pvReport") || "Report",
                    style: "destructive",
                    onPress: () =>
                      void reportContent(
                        {
                          targetType: "listing_comment",
                          targetId: item.id,
                          reason: "Inappropriate promo comment",
                        },
                        token,
                      )
                        .then(() =>
                          Alert.alert(t("pvReportSent") || "Reported", t("pvReportThanks") || "Thanks — our team will review."),
                        )
                        .catch((e: unknown) =>
                          Alert.alert(
                            t("pvLoadError") || "Report failed",
                            e instanceof Error ? e.message : tr("Try again"),
                          ),
                        ),
                  },
                ]);
              }}
            >
              <Text style={[styles.action, styles.danger]}>{t("pvReport") || "Report"}</Text>
            </Pressable>
            <Pressable
              testID={`promo-comment-block-${item.id}`}
              hitSlop={8}
              onPress={() => {
                if (!token) {
                  onRequireAuth?.();
                  return;
                }
                if (!item.userId) return;
                Alert.alert(
                  t("pvBlockUser") || "Block user",
                  t("pvBlockUserBody") || "You will no longer see this user’s comments. Continue?",
                  [
                    { text: t("common_cancel") || "Cancel", style: "cancel" },
                    {
                      text: t("pvBlock") || "Block",
                      style: "destructive",
                      onPress: () =>
                        void blockUser(Number(item.userId), token)
                          .then(() =>
                            Alert.alert(t("pvBlocked") || "Blocked", t("pvBlockedBody") || "User blocked."),
                          )
                          .catch((e: unknown) =>
                            Alert.alert(
                              t("pvLoadError") || "Block failed",
                              e instanceof Error ? e.message : tr("Try again"),
                            ),
                          ),
                    },
                  ],
                );
              }}
            >
              <Text style={[styles.action, styles.danger]}>{t("pvBlock") || "Block"}</Text>
            </Pressable>
            </>
          )}
        </View>
        {(item.replies || []).map((r) => renderComment(r, true))}
      </View>
    </View>
  );

  const emptyMessage = error || (listing ? tr("No comments yet. Start the conversation.") : t("pvCommentsEmpty"));

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} style={listing ? styles.backdropListing : styles.backdrop} onPress={onClose} />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[
            listing ? styles.sheetListing : styles.sheet,
            { paddingBottom: Math.max(insets.bottom, listing ? 10 : 12) },
            listing ? { paddingTop: Math.max(insets.top, 8) } : null,
          ]}
        >
          {!listing ? <View style={styles.handle} /> : null}
          <View style={[styles.header, listing && styles.headerListing]}>
            <Text style={[styles.title, listing && styles.titleListing]} numberOfLines={1}>
              {listing ? t("pvComments") : `${t("pvComments")} · ${commentCount}`}
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={styles.closeHit}
              testID="promo-comments-close"
              accessibilityRole="button"
              accessibilityLabel={tr("Close")}
            >
              <Feather name="x" size={listing ? 24 : 22} color="#0F172A" />
            </Pressable>
          </View>

          {loading ? (
            <View style={[styles.loadingWrap, listing && styles.loadingWrapListing]}>
              <ActivityIndicator color={listing ? "#F97316" : colors.flexaGreen} />
            </View>
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(c) => String(c.id)}
              // Only listing (full-height) can flex-grow the list. Promo sheet
              // sizes from min/max height — flex:1 there collapses the list.
              style={listing ? styles.listFlex : undefined}
              contentContainerStyle={[
                styles.list,
                listing && comments.length === 0 && styles.listEmpty,
                !listing && comments.length === 0 && styles.listEmptyPromo,
              ]}
              ListEmptyComponent={
                <View style={[styles.emptyWrap, !listing && styles.emptyWrapPromo]}>
                  <Text style={[styles.empty, listing && styles.emptyListing]}>{emptyMessage}</Text>
                </View>
              }
              renderItem={({ item }) => renderComment(item)}
              keyboardShouldPersistTaps="handled"
            />
          )}

          {replyTo ? (
            <View style={styles.replyBar}>
              <Text style={styles.replyText} numberOfLines={1}>
                {t("pvReply")} @{replyTo.userName}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={() => setReplyTo(null)} hitSlop={8}>
                <Feather name="x" size={16} color="#64748B" />
              </Pressable>
            </View>
          ) : null}

          <View style={[styles.composer, listing && styles.composerListing]}>
            <TextInput
              style={[styles.input, listing && styles.inputListing]}
              value={text}
              onChangeText={setText}
              placeholder={listing ? tr("Write a comment…") : t("pvWriteComment")}
              placeholderTextColor="#94A3B8"
              multiline
              textAlignVertical="center"
              testID="promo-comment-input"
            />
            <Pressable
              style={[
                listing ? styles.sendIcon : styles.send,
                (!text.trim() || sending) && styles.sendDisabled,
              ]}
              onPress={() => void send()}
              disabled={!text.trim() || sending}
              testID="promo-comment-send"
              accessibilityRole="button"
              accessibilityLabel={t("pvSend")}
            >
              {sending ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : listing ? (
                <Feather name="send" size={18} color="#FFFFFF" />
              ) : (
                <Text style={styles.sendText}>{t("pvSend")}</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.35)" },
  backdropListing: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(15,23,42,0.2)" },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: "72%",
    minHeight: "48%",
  },
  sheetListing: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    maxHeight: "100%",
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
    minHeight: 48,
  },
  headerListing: {
    paddingTop: 4,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  title: { flex: 1, fontSize: 16, fontWeight: "800", color: "#0F172A", paddingRight: 12 },
  titleListing: { fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },
  closeHit: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingWrap: { alignItems: "center", justifyContent: "center", minHeight: 160, paddingVertical: 24 },
  loadingWrapListing: { flex: 1 },
  listFlex: { flex: 1 },
  list: { paddingHorizontal: 16, paddingBottom: 16 },
  listEmpty: { flexGrow: 1, justifyContent: "center" },
  listEmptyPromo: { paddingVertical: 28 },
  emptyWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  emptyWrapPromo: { paddingVertical: 28, minHeight: 120 },
  empty: { textAlign: "center", color: "#64748B", fontSize: 13, lineHeight: 20 },
  emptyListing: { fontSize: 15, color: "#94A3B8", lineHeight: 22 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 14 },
  nested: { marginLeft: 28, marginTop: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#E2E8F0" },
  avatarEmpty: { alignItems: "center", justifyContent: "center" },
  body: { flex: 1, minWidth: 0 },
  name: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  content: { fontSize: 13, color: "#334155", marginTop: 2, lineHeight: 18 },
  actions: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 6 },
  action: { fontSize: 12, fontWeight: "700", color: colors.flexaGreen },
  danger: { color: "#DC2626" },
  replyBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 6,
    gap: 8,
  },
  replyText: { fontSize: 12, color: "#64748B", flex: 1 },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#E2E8F0",
  },
  composerListing: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
  },
  inputListing: {
    borderRadius: 14,
    minHeight: 48,
    backgroundColor: "#F1F5F9",
    borderColor: "#E2E8F0",
  },
  send: {
    backgroundColor: colors.flexaGreen,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  sendIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: { opacity: 0.45 },
  sendText: { color: "#fff", fontWeight: "800", fontSize: 13 },
});
