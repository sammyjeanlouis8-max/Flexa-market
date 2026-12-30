/**
 * Wholesale product likes + comments sheet.
 * Likes are public reactions — independent from private favorites.
 */
import { blockUser } from "@/lib/engagementApi";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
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
import { useLanguage } from "@/context/LanguageContext";
import {
  emptyWholesaleProductSocial,
  fetchWholesaleProductSocial,
  postWholesaleProductSocial,
  type WholesaleProductSocial,
  type WholesaleSocialComment,
} from "@/lib/wholesaleApi";
import { WHOLESALE_COLORS as C } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

const COMMENT_MAX = 500;

function relativeTime(iso: string, t: (k: string) => string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "";
  const m = Math.floor(ms / 60_000);
  if (m < 1) return t("wholesale_socialJustNow") || "Just now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString();
}

export function ProductSocial({
  productId,
  productTitle,
  country,
  compact = false,
}: {
  productId: number;
  productTitle?: string;
  country?: string;
  compact?: boolean;
}) {
  const tr = useScreenText();
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [social, setSocial] = useState<WholesaleProductSocial>(emptyWholesaleProductSocial());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busyLike, setBusyLike] = useState(false);
  const [busyComment, setBusyComment] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const heartScale = useRef(new Animated.Value(1)).current;

  const load = useCallback(
    async (offset = 0, append = false) => {
      if (!Number.isFinite(productId) || productId <= 0) return;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const data = await fetchWholesaleProductSocial(productId, {
          token,
          country,
          offset,
          limit: 20,
        });
        setSocial((prev) =>
          append
            ? {
                ...data,
                comments: [...prev.comments, ...data.comments],
              }
            : data,
        );
      } catch (e: any) {
        if (!append) {
          setError(e?.message || tr("Failed"));
          setSocial(emptyWholesaleProductSocial());
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [productId, token, country],
  );

  useEffect(() => {
    void load(0, false);
  }, [load]);

  const requireAuth = () => {
    if (token && user) return true;
    router.push("/auth/login" as any);
    return false;
  };

  const pulseHeart = () => {
    Animated.sequence([
      Animated.timing(heartScale, { toValue: 1.28, duration: 120, useNativeDriver: true }),
      Animated.timing(heartScale, { toValue: 1, duration: 140, useNativeDriver: true }),
    ]).start();
  };

  const onToggleLike = async () => {
    if (!requireAuth() || busyLike) return;
    const nextLiked = !social.liked;
    const prev = social;
    setBusyLike(true);
    setSocial({
      ...prev,
      liked: nextLiked,
      likes: Math.max(0, prev.likes + (nextLiked ? 1 : -1)),
    });
    if (nextLiked) pulseHeart();
    try {
      const data = await postWholesaleProductSocial(
        productId,
        { action: nextLiked ? "like" : "unlike" },
        { token: token!, country },
      );
      setSocial((s) => ({
        ...data,
        comments: s.comments.length ? s.comments : data.comments,
        next: s.next ?? data.next,
      }));
    } catch (e: any) {
      setSocial(prev);
      Alert.alert("", e?.message || (t("wholesale_socialError") || "Could not update like"));
    } finally {
      setBusyLike(false);
    }
  };

  const onPostComment = async () => {
    if (!requireAuth() || busyComment) return;
    const body = draft.replace(/\s+/g, " ").trim();
    if (!body) {
      Alert.alert("", t("wholesale_socialCommentRequired") || "Add a comment");
      return;
    }
    if (body.length > COMMENT_MAX) return;
    setBusyComment(true);
    try {
      const data = await postWholesaleProductSocial(
        productId,
        { action: "comment", body },
        { token: token!, country },
      );
      setDraft("");
      setSocial(data);
    } catch (e: any) {
      Alert.alert("", e?.message || (t("wholesale_socialError") || "Could not post comment"));
    } finally {
      setBusyComment(false);
    }
  };

  const moderationLabels: Record<string, string[]> = {
  "en": [
    "Report comment",
    "Block author",
    "Report sent",
    "Author blocked"
  ],
  "ht": [
    "Rapòte kòmantè",
    "Bloke otè a",
    "Rapò a ale",
    "Otè a bloke"
  ],
  "fr": [
    "Signaler le commentaire",
    "Bloquer l’auteur",
    "Signalement envoyé",
    "Auteur bloqué"
  ],
  "es": [
    "Denunciar comentario",
    "Bloquear al autor",
    "Denuncia enviada",
    "Autor bloqueado"
  ]
};
  const [reportLabel, blockLabel, sentLabel, blockedLabel] = moderationLabels[lang] ?? moderationLabels.en;
  const moderate = (comment: WholesaleSocialComment, block: boolean) => {
    if (!token || busyComment) return;
    const label = block ? blockLabel : reportLabel;
    Alert.alert(label + " ?", comment.user.name, [
      { text: t("common_cancel") || "Cancel", style: "cancel" },
      { text: label, style: "destructive", onPress: async () => {
        setBusyComment(true);
        try {
          if (block) await blockUser(comment.user.id, token);
          else await postWholesaleProductSocial(productId, { action: "report", commentId: comment.id }, { token, country });
          if (block) await load();
          Alert.alert(block ? blockedLabel : sentLabel);
        } catch {
          Alert.alert(t("wholesale_socialError") || "Could not update");
        } finally { setBusyComment(false); }
      } },
    ]);
  };

  const onDeleteComment = (comment: WholesaleSocialComment) => {
    if (!requireAuth() || !comment.canDelete) return;
    Alert.alert(
      t("wholesale_socialDelete") || "Delete",
      t("wholesale_socialDeleteConfirm") || "Delete this comment?",
      [
        { text: t("cancel") || "Cancel", style: "cancel" },
        {
          text: t("wholesale_socialDelete") || "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                const data = await postWholesaleProductSocial(
                  productId,
                  { action: "delete", commentId: comment.id },
                  { token: token!, country },
                );
                setSocial(data);
              } catch (e: any) {
                Alert.alert("", e?.message || tr("Could not delete"));
              }
            })();
          },
        },
      ],
    );
  };

  const onShare = async () => {
    try {
      await Share.share({
        message: `${productTitle || "Flexa Wholesale"}\nhttps://flexamarket.com/api/og/wholesale/${productId}`,
      });
    } catch {
      /* ignore */
    }
  };

  const likeLabel = lang === "fr" ? "J’aime" : t("wholesale_socialLike") || "Like";
  const commentsLabel = lang === "fr"
    ? (social.count > 1 ? "commentaires" : "commentaire")
    : t("wholesale_socialComments") || "Comments";
  const shareLabel = t("wholesale_socialShare") || "Share";

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]} testID="wholesale-product-social">
      <View style={[styles.row, compact && styles.compactRow]}>
        <Pressable
          style={styles.action}
          onPress={() => void onToggleLike()}
          disabled={busyLike}
          hitSlop={6}
          testID="wholesale-social-like"
          accessibilityLabel={likeLabel}
        >
          <Animated.View style={{ transform: [{ scale: heartScale }] }}>
            <Feather
              name="heart"
              size={compact ? 16 : 18}
              color={social.liked ? C.likeActive : C.secondaryText}
              style={social.liked ? { fontWeight: "700" } : undefined}
            />
          </Animated.View>
          <Text style={[styles.actionText, social.liked && styles.likedText]}>
            {social.likes} {likeLabel}
          </Text>
        </Pressable>

        <Pressable
          style={styles.action}
          onPress={() => setSheetOpen(true)}
          hitSlop={6}
          testID="wholesale-social-comments"
          accessibilityLabel={commentsLabel}
        >
          <Feather name="message-circle" size={compact ? 16 : 18} color={C.secondaryText} />
          <Text style={styles.actionText}>
            {social.count} {commentsLabel}
          </Text>
        </Pressable>

        {!compact ? (
          <Pressable
            style={styles.action}
            onPress={() => void onShare()}
            hitSlop={6}
            testID="wholesale-social-share"
            accessibilityLabel={shareLabel}
          >
            <Feather name="share-2" size={18} color={C.secondaryText} />
            <Text style={styles.actionText}>{shareLabel}</Text>
          </Pressable>
        ) : null}
      </View>

      <Modal
        visible={sheetOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setSheetOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} />
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={[styles.sheet, { paddingBottom: Math.max(12, insets.bottom) }]}
          >
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>
                {commentsLabel} ({social.count})
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")}
                onPress={() => setSheetOpen(false)}
                hitSlop={10}
                testID="wholesale-social-sheet-close"
                style={styles.closeBtn}
              >
                <Feather name="x" size={20} color={C.text} />
              </Pressable>
            </View>

            {loading ? (
              <ActivityIndicator color={C.primary} style={{ marginVertical: 24 }} />
            ) : error ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>{error}</Text>
                <Pressable onPress={() => void load(0, false)} style={styles.retry}>
                  <Text style={styles.retryText}>{t("wholesale_retry") || "Retry"}</Text>
                </Pressable>
              </View>
            ) : social.comments.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>
                  {t("wholesale_socialNoComments") || "No comments"}
                </Text>
                <Text style={styles.emptyText}>
                  {t("wholesale_socialBeFirst") || "Be the first to comment"}
                </Text>
              </View>
            ) : (
              <ScrollView
                style={styles.list}
                keyboardShouldPersistTaps="handled"
                testID="wholesale-social-comment-list"
              >
                {social.comments.map((c) => (
                  <View key={c.id} style={styles.commentRow} testID={`wholesale-social-comment-${c.id}`}>
                    {c.user.avatar ? (
                      <Image source={{ uri: c.user.avatar }} style={styles.avatar} contentFit="cover" />
                    ) : (
                      <View style={[styles.avatar, styles.avatarEmpty]}>
                        <Feather name="user" size={14} color={C.primary} />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <View style={styles.commentMeta}>
                        <Text style={styles.userName} numberOfLines={1}>
                          {c.user.name}
                        </Text>
                        <Text style={styles.time}>{relativeTime(c.createdAt, t)}</Text>
                      </View>
                      <Text style={styles.commentBody}>{c.body}</Text>
                      {user && user.id !== c.user.id && (
                        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14 }}>
                          {[reportLabel, blockLabel].map((label, index) => (
                            <Pressable key={label} disabled={busyComment} accessibilityRole="button"
                              style={{ minHeight: 44, justifyContent: "center" }} onPress={() => moderate(c, index === 1)}>
                              <Text style={styles.deleteText}>{label}</Text>
                            </Pressable>
                          ))}
                        </View>
                      )}
                      {c.canDelete ? (
                        <Pressable
                          onPress={() => onDeleteComment(c)}
                          hitSlop={8}
                          testID={`wholesale-social-delete-${c.id}`}
                        >
                          <Text style={styles.deleteText}>
                            {t("wholesale_socialDelete") || "Delete"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ))}
                {social.next != null ? (
                  <Pressable
                    style={styles.moreBtn}
                    disabled={loadingMore}
                    onPress={() => void load(social.next!, true)}
                    testID="wholesale-social-load-more"
                  >
                    {loadingMore ? (
                      <ActivityIndicator color={C.primary} />
                    ) : (
                      <Text style={styles.moreText}>{t("wholesale_loadMore") || "Load more"}</Text>
                    )}
                  </Pressable>
                ) : null}
              </ScrollView>
            )}

            <View style={styles.composer}>
              <TextInput
                style={styles.input}
                value={draft}
                onChangeText={(v) => setDraft(v.slice(0, COMMENT_MAX))}
                placeholder={t("wholesale_socialAddComment") || "Add a comment"}
                placeholderTextColor={C.secondaryText}
                maxLength={COMMENT_MAX}
                multiline
                testID="wholesale-social-input"
              />
              <Pressable
                style={[styles.sendBtn, (busyComment || !draft.trim()) && styles.sendDisabled]}
                onPress={() => void onPostComment()}
                disabled={busyComment || !draft.trim()}
                testID="wholesale-social-post"
              >
                {busyComment ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.sendText}>{t("wholesale_socialPost") || "Post"}</Text>
                )}
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12, marginBottom: 4 },
  wrapCompact: { marginTop: 6 },
  compactRow: { rowGap: 0 },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    paddingVertical: 4,
  },
  actionText: { fontSize: 13, fontWeight: "600", color: C.secondaryText },
  likedText: { color: C.likeActive },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(16,24,40,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: "88%",
    minHeight: 360,
    paddingHorizontal: 16,
  },
  handle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: C.border,
    marginTop: 10,
    marginBottom: 8,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.border,
  },
  sheetTitle: { fontSize: 17, fontWeight: "800", color: C.text },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { flexGrow: 0, maxHeight: 360, marginTop: 8 },
  commentRow: { flexDirection: "row", gap: 10, paddingVertical: 12 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.mint },
  avatarEmpty: { alignItems: "center", justifyContent: "center" },
  commentMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  userName: { flex: 1, fontSize: 13, fontWeight: "700", color: C.text },
  time: { fontSize: 11, color: C.secondaryText },
  commentBody: { fontSize: 14, color: C.text, lineHeight: 20 },
  deleteText: { marginTop: 6, fontSize: 12, fontWeight: "700", color: C.danger },
  emptyBox: { paddingVertical: 36, alignItems: "center", gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: "800", color: C.text },
  emptyText: { fontSize: 13, color: C.secondaryText, textAlign: "center" },
  retry: {
    marginTop: 10,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  retryText: { color: C.primary, fontWeight: "800" },
  moreBtn: {
    alignSelf: "center",
    minHeight: 44,
    paddingHorizontal: 16,
    marginVertical: 8,
    justifyContent: "center",
  },
  moreText: { color: C.primary, fontWeight: "800" },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: C.border,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: C.text,
    backgroundColor: C.softBackground,
  },
  sendBtn: {
    minWidth: 72,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: C.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  sendDisabled: { opacity: 0.45 },
  sendText: { color: "#fff", fontWeight: "800", fontSize: 13 },
});
