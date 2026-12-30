/**
 * Premium Core product Comments bottom sheet — matches Flexa Market reference.
 * Listing-only (not Wholesale / Music / vertical modules).
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { blockUser, reportContent } from "@/lib/engagementApi";
import { setMusicChromeSuppressed } from "@/lib/musicPlayer";
import {
  deleteListingComment,
  fetchListingCommentsPage,
  likeListingComment,
  patchListingComment,
  postListingComment,
  type PromoComment,
} from "@/lib/videosApi";
import { useScreenText } from "@/hooks/useScreenText";

const QUICK_EMOJIS = ["❤️", "😍", "😂", "🔥", "👍", "👏", "🙌", "😊"] as const;
const PAGE_SIZE = 20;

type Props = {
  visible: boolean;
  listingId: number;
  commentCount: number;
  onClose: () => void;
  onCountChange?: (count: number) => void;
};

function timeAgo(dateStr?: string): string {
  if (!dateStr) return "";
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (!Number.isFinite(diff) || diff < 0) return "";
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

function Avatar({ uri, name, size = 36 }: { uri?: string | null; name?: string; size?: number }) {
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={styles.avatarLetter}>{(name || "?").charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export default function CoreCommentsSheet({
  visible,
  listingId,
  commentCount,
  onClose,
  onCountChange,
}: Props) {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token, user } = useAuth();
  const inputRef = useRef<TextInput>(null);
  const sendingLock = useRef(false);

  const [comments, setComments] = useState<PromoComment[]>([]);
  const [total, setTotal] = useState(commentCount);
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<PromoComment | null>(null);
  const [editing, setEditing] = useState<PromoComment | null>(null);
  const [sending, setSending] = useState(false);
  const [expandedReplies, setExpandedReplies] = useState<Record<number, boolean>>({});
  const [emojiOpen, setEmojiOpen] = useState(false);

  const displayTotal = Math.max(total, comments.length, commentCount);

  const load = useCallback(
    async (mode: "reset" | "more" = "reset") => {
      if (!listingId) return;
      if (mode === "more") setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const nextOffset = mode === "more" ? offset : 0;
        const page = await fetchListingCommentsPage(listingId, {
          token,
          limit: PAGE_SIZE,
          offset: nextOffset,
          sort: "newest",
        });
        setComments((prev) => (mode === "more" ? [...prev, ...page.comments] : page.comments));
        setTotal(page.total);
        setHasMore(page.hasMore);
        setOffset(nextOffset + page.comments.length);
        onCountChange?.(page.total);
      } catch (e) {
        setError(e instanceof Error ? e.message : tr("Could not load comments"));
        if (mode === "reset") setComments([]);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [listingId, token, offset, onCountChange],
  );

  useEffect(() => {
    if (!visible) return;
    void load("reset");
  }, [visible, listingId]); // eslint-disable-line react-hooks/exhaustive-deps -- reset on open only

  useEffect(() => {
    if (!visible) return;
    setMusicChromeSuppressed(true);
    return () => setMusicChromeSuppressed(false);
  }, [visible]);

  const insertEmoji = (emoji: string) => {
    setText((prev) => `${prev}${emoji}`);
    setEmojiOpen(false);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const submit = async () => {
    const content = text.trim();
    if (!content || sendingLock.current) return;
    if (!token) {
      onClose();
      router.push("/login" as any);
      return;
    }
    sendingLock.current = true;
    setSending(true);
    try {
      if (editing) {
        const updated = await patchListingComment(editing.id, content, { token });
        setComments((prev) =>
          prev.map((c) =>
            c.id === editing.id
              ? { ...c, content: updated.content, isEdited: true, editedAt: updated.editedAt ?? new Date().toISOString() }
              : {
                  ...c,
                  replies: (c.replies || []).map((r) =>
                    r.id === editing.id
                      ? { ...r, content: updated.content, isEdited: true, editedAt: updated.editedAt ?? new Date().toISOString() }
                      : r,
                  ),
                },
          ),
        );
        setEditing(null);
        setText("");
      } else {
        const created = await postListingComment(listingId, content, {
          token,
          parentId: replyTo?.id ?? null,
        });
        if (replyTo) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === replyTo.id ? { ...c, replies: [...(c.replies || []), created] } : c,
            ),
          );
          setExpandedReplies((m) => ({ ...m, [replyTo.id]: true }));
        } else {
          setComments((prev) => [created, ...prev]);
          setTotal((t) => t + 1);
          onCountChange?.(displayTotal + 1);
        }
        setText("");
        setReplyTo(null);
      }
    } catch (e) {
      Alert.alert(tr("Comment"), e instanceof Error ? e.message : tr("Could not save"));
      // Preserve typed text on failure
    } finally {
      setSending(false);
      sendingLock.current = false;
    }
  };

  const toggleLike = async (comment: PromoComment) => {
    if (!token) {
      Alert.alert(tr("Sign in"), tr("Sign in to like comments."));
      return;
    }
    const next = !(comment.isLikedByMe || comment.isLiked);
    try {
      const res = await likeListingComment(comment.id, next, { token });
      const apply = (c: PromoComment): PromoComment =>
        c.id === comment.id
          ? { ...c, likeCount: res.likeCount, isLiked: res.isLikedByMe, isLikedByMe: res.isLikedByMe }
          : {
              ...c,
              replies: (c.replies || []).map((r) =>
                r.id === comment.id
                  ? { ...r, likeCount: res.likeCount, isLiked: res.isLikedByMe, isLikedByMe: res.isLikedByMe }
                  : r,
              ),
            };
      setComments((prev) => prev.map(apply));
    } catch (e) {
      Alert.alert(tr("Like"), e instanceof Error ? e.message : tr("Failed"));
    }
  };

  const confirmDelete = (comment: PromoComment) => {
    Alert.alert(tr("Delete comment"), tr("Delete this comment permanently?"), [
      { text: tr("Cancel"), style: "cancel" },
      {
        text: tr("Delete"),
        style: "destructive",
        onPress: () =>
          void deleteListingComment(comment.id, { token: token! })
            .then(() => {
              setComments((prev) =>
                prev
                  .filter((c) => c.id !== comment.id)
                  .map((c) => ({
                    ...c,
                    replies: (c.replies || []).filter((r) => r.id !== comment.id),
                  })),
              );
              setTotal((t) => Math.max(0, t - 1));
              onCountChange?.(Math.max(0, displayTotal - 1));
            })
            .catch((e) => Alert.alert(tr("Delete"), e instanceof Error ? e.message : tr("Failed"))),
      },
    ]);
  };

  const openMenu = (comment: PromoComment) => {
    const isOwner = user?.id === comment.userId;
    const options = ["Copy text"];
    if (isOwner) options.unshift("Edit", "Delete");
    else {
      options.push("Report");
      if (token && comment.userId) options.push("Block user");
    }
    options.push("Cancel");
    const cancelButtonIndex = options.length - 1;
    const destructiveButtonIndex = isOwner
      ? options.indexOf("Delete")
      : options.indexOf("Block user") >= 0
        ? options.indexOf("Block user")
        : undefined;

    const runReport = () => {
      if (!token) return;
      void reportContent(
        { targetType: "comment", targetId: comment.id, reason: "Reported product comment" },
        token,
      )
        .then(() => Alert.alert(tr("Reported"), tr("Thanks — moderators will review.")))
        .catch((e) => Alert.alert(tr("Report"), e instanceof Error ? e.message : tr("Failed")));
    };

    const runBlock = () => {
      if (!token || !comment.userId) return;
      Alert.alert(tr("Block user"), tr("You will no longer see this user’s comments or messages. Continue?"), [
        { text: tr("Cancel"), style: "cancel" },
        {
          text: tr("Block"),
          style: "destructive",
          onPress: () =>
            void blockUser(Number(comment.userId), token)
              .then(() => Alert.alert(tr("Blocked"), tr("User blocked.")))
              .catch((e) => Alert.alert(tr("Block failed"), e instanceof Error ? e.message : tr("Try again"))),
        },
      ]);
    };

    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options, cancelButtonIndex, destructiveButtonIndex },
        (idx) => {
          const label = options[idx];
          if (label === "Edit") {
            setEditing(comment);
            setReplyTo(null);
            setText(comment.content);
            inputRef.current?.focus();
          } else if (label === "Delete") confirmDelete(comment);
          else if (label === "Copy text") void Share.share({ message: comment.content });
          else if (label === "Report") runReport();
          else if (label === "Block user") runBlock();
        },
      );
      return;
    }

    Alert.alert(tr("Comment"), undefined, [
      isOwner
        ? {
            text: tr("Edit"),
            onPress: () => {
              setEditing(comment);
              setReplyTo(null);
              setText(comment.content);
              inputRef.current?.focus();
            },
          }
        : undefined,
      isOwner ? { text: tr("Delete"), style: "destructive", onPress: () => confirmDelete(comment) } : undefined,
      { text: tr("Copy text"), onPress: () => void Share.share({ message: comment.content }) },
      !isOwner && token
        ? {
            text: tr("Report"),
            onPress: runReport,
          }
        : undefined,
      !isOwner && token && comment.userId
        ? {
            text: tr("Block user"),
            style: "destructive",
            onPress: runBlock,
          }
        : undefined,
      { text: tr("Cancel"), style: "cancel" },
    ].filter(Boolean) as any);
  };

  const renderComment = (item: PromoComment, nested = false) => {
    const replies = item.replies || [];
    const open = !!expandedReplies[item.id];
    return (
      <View key={item.id} style={[styles.row, nested && styles.nested]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Open profile")} onPress={() => router.push(`/shop/${item.userId}` as any)}>
          <Avatar uri={item.userAvatar} name={item.userName} />
        </Pressable>
        <View style={styles.body}>
          <View style={styles.metaRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Open profile")} onPress={() => router.push(`/shop/${item.userId}` as any)} style={styles.nameWrap}>
              <Text style={styles.name} numberOfLines={1}>
                {item.userName}
              </Text>
              {item.isVerifiedBuyer ? (
                <View style={styles.verifiedBadge}>
                  <Feather name="check" size={10} color="#FFF" />
                  <Text style={styles.verifiedText}>{tr("Verified Buyer")}</Text>
                </View>
              ) : item.userIsVerified ? (
                <Feather name="check-circle" size={14} color="#0B5F4B" />
              ) : null}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("More options")}
              testID={`core-comment-menu-${item.id}`}
              onPress={() => openMenu(item)}
              hitSlop={10}
              style={styles.moreBtn}
            >
              <Feather name="more-horizontal" size={18} color="#94A3B8" />
            </Pressable>
          </View>
          <Text style={styles.content}>{item.content}</Text>
          <View style={styles.actionRow}>
            <Text style={styles.time}>{tr(timeAgo(item.createdAt))}</Text>
            {item.isEdited ? (
              <Text style={styles.edited}>
                <Feather name="edit-2" size={10} color="#94A3B8" /> {tr("Edited")}
              </Text>
            ) : null}
            <Pressable style={styles.likeBtn} onPress={() => void toggleLike(item)} hitSlop={6}>
              <Feather
                name="thumbs-up"
                size={14}
                color={item.isLikedByMe || item.isLiked ? "#F97316" : "#64748B"}
              />
              <Text style={[styles.likeCount, (item.isLikedByMe || item.isLiked) && styles.likeCountActive]}>
                {item.likeCount || 0}
              </Text>
            </Pressable>
            {!nested ? (
              <Pressable
                onPress={() => {
                  setReplyTo(item);
                  setEditing(null);
                  inputRef.current?.focus();
                }}
                hitSlop={6}
              >
                <Text style={styles.replyLink}>{tr("Reply")}</Text>
              </Pressable>
            ) : null}
          </View>
          {!nested && replies.length > 0 ? (
            <Pressable
              style={styles.repliesToggle}
              onPress={() => setExpandedReplies((m) => ({ ...m, [item.id]: !open }))}
            >
              <Text style={styles.repliesToggleText}>
                {open ? tr("Hide replies") : `${replies.length} ${replies.length === 1 ? "reply" : "replies"}`}
              </Text>
              <Feather name={open ? "chevron-up" : "chevron-down"} size={14} color="#F97316" />
            </Pressable>
          ) : null}
          {!nested && open ? replies.map((r) => renderComment(r, true)) : null}
        </View>
      </View>
    );
  };

  const remaining = Math.max(0, displayTotal - comments.length);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} style={styles.backdrop} onPress={onClose} />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 10) }]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{tr("Comments (")}{displayTotal})</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={onClose} hitSlop={10} style={styles.closeHit} testID="core-comments-close">
              <Feather name="x" size={22} color="#0F172A" />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.emojiBar}
            style={styles.emojiBarWrap}
          >
            {QUICK_EMOJIS.map((e) => (
              <Pressable hitSlop={4} key={e} style={styles.emojiChip} onPress={() => insertEmoji(e)}>
                <Text style={styles.emojiGlyph}>{e}</Text>
              </Pressable>
            ))}
          </ScrollView>

          {(replyTo || editing) && (
            <View style={styles.contextBar}>
              <Text style={styles.contextText} numberOfLines={1}>
                {editing ? tr("Editing comment") : tr("Replying to @{0}", replyTo?.userName)}
              </Text>
              <Pressable
                onPress={() => {
                  setReplyTo(null);
                  setEditing(null);
                  if (editing) setText("");
                }}
              >
                <Text style={styles.contextCancel}>{editing ? tr("Cancel") : "✕"}</Text>
              </Pressable>
            </View>
          )}

          <View style={styles.composer}>
            <Avatar uri={(user as any)?.avatar || (user as any)?.avatarUrl} name={user?.name || "You"} size={34} />
            <View style={styles.inputWrap}>
              <TextInput
                ref={inputRef}
                style={styles.input}
                value={text}
                onChangeText={setText}
                placeholder={tr("Write a comment...")}
                placeholderTextColor="#94A3B8"
                multiline
                maxLength={1000}
                testID="core-comment-input"
              />
              <Pressable
                style={styles.emojiInInput}
                onPress={() => setEmojiOpen((v) => !v)}
                hitSlop={8}
                accessibilityLabel={tr("Emoji")}
              >
                <Text style={{ fontSize: 18 }}>😊</Text>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Send")}
              hitSlop={2}
              style={[styles.send, (!text.trim() || sending) && styles.sendDisabled]}
              onPress={() => void submit()}
              disabled={!text.trim() || sending}
              testID="core-comment-send"
            >
              {sending ? (
                <ActivityIndicator color="#FFF" size="small" />
              ) : (
                <Feather name="send" size={18} color="#FFF" />
              )}
            </Pressable>
          </View>

          {emojiOpen ? (
            <View style={styles.emojiPanel}>
              {QUICK_EMOJIS.map((e) => (
                <Pressable key={`panel-${e}`} onPress={() => insertEmoji(e)} style={styles.emojiPanelBtn}>
                  <Text style={{ fontSize: 26 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {loading ? (
            <ActivityIndicator color="#F97316" style={{ marginTop: 28 }} />
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(c) => String(c.id)}
              style={styles.list}
              contentContainerStyle={comments.length === 0 ? styles.listEmpty : styles.listContent}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={styles.empty}>{error || tr("No comments yet. Start the conversation.")}</Text>
              }
              renderItem={({ item }) => renderComment(item)}
              ListFooterComponent={
                hasMore || remaining > 0 ? (
                  <Pressable
                    style={styles.moreComments}
                    onPress={() => void load("more")}
                    disabled={loadingMore}
                  >
                    {loadingMore ? (
                      <ActivityIndicator color="#F97316" />
                    ) : (
                      <>
                        <Text style={styles.moreCommentsText}>
                          {tr("Show more comments (")}{remaining || "…" })
                        </Text>
                        <Feather name="chevron-down" size={16} color="#64748B" />
                      </>
                    )}
                  </Pressable>
                ) : null
              }
            />
          )}
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(15,23,42,0.35)" },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: "88%",
    minHeight: "58%",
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
    paddingTop: 10,
    paddingBottom: 6,
  },
  title: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  closeHit: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  emojiBarWrap: { maxHeight: 48, marginBottom: 4 },
  emojiBar: { paddingHorizontal: 12, gap: 8, alignItems: "center" },
  emojiChip: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  emojiGlyph: { fontSize: 20 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: "#F1F5F9",
    borderRadius: 22,
    paddingLeft: 14,
    paddingRight: 8,
    minHeight: 44,
    maxHeight: 110,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: "#0F172A",
    paddingVertical: 10,
    maxHeight: 100,
  },
  emojiInInput: { paddingBottom: 10, paddingHorizontal: 4 },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#F97316",
    alignItems: "center",
    justifyContent: "center",
  },
  sendDisabled: { opacity: 0.4 },
  emojiPanel: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  emojiPanelBtn: { padding: 6 },
  contextBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  contextText: { flex: 1, fontSize: 12, color: "#64748B", fontWeight: "600" },
  contextCancel: { color: "#F97316", fontWeight: "700", fontSize: 13, marginLeft: 8 },
  list: { flexGrow: 1 },
  listContent: { paddingHorizontal: 14, paddingBottom: 20 },
  listEmpty: { flexGrow: 1, justifyContent: "center", padding: 24 },
  empty: { textAlign: "center", color: "#94A3B8", fontSize: 14 },
  row: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E2E8F0",
  },
  nested: { marginLeft: 28, borderBottomWidth: 0, paddingVertical: 8 },
  avatarFallback: {
    backgroundColor: "#0B5F4B",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: { color: "#FFF", fontWeight: "800", fontSize: 14 },
  body: { flex: 1, minWidth: 0 },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  nameWrap: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: "700", color: "#0F172A" },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#7C3AED",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  verifiedText: { color: "#FFF", fontSize: 10, fontWeight: "700" },
  moreBtn: { padding: 4 },
  content: { marginTop: 4, fontSize: 14, lineHeight: 20, color: "#1E293B" },
  actionRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 },
  time: { fontSize: 11, color: "#94A3B8" },
  edited: { fontSize: 11, color: "#94A3B8", fontStyle: "italic" },
  likeBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  likeCount: { fontSize: 12, color: "#64748B", fontWeight: "600" },
  likeCountActive: { color: "#F97316" },
  replyLink: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  repliesToggle: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8 },
  repliesToggleText: { fontSize: 12, fontWeight: "700", color: "#F97316" },
  moreComments: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 16,
  },
  moreCommentsText: { fontSize: 13, fontWeight: "600", color: "#64748B" },
});
