import { useState, useRef, useEffect, useCallback } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MessageCircle, Reply, MoreVertical, Trash2, SendHorizontal, Loader2, BadgeCheck, Ban } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { AdminBlockModal } from "@/components/AdminBlockModal";
import { useToast } from "@/hooks/use-toast";
import { useRestriction } from "@/hooks/useRestriction";
import { RestrictionBanner } from "@/components/RestrictionBanner";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { EmojiPickerButton, insertEmojiAtCursor } from "@/components/EmojiPickerButton";

interface CommentUser {
  userId: number;
  userName: string;
  userAvatar?: string | null;
  userIsVerified?: boolean;
  isVerifiedBuyer?: boolean;
}

interface CommentReply extends CommentUser {
  id: number;
  content: string;
  isDeleted: boolean;
  isEdited?: boolean;
  createdAt: string;
  parentId: number;
  likeCount?: number;
  isLikedByMe?: boolean;
}

interface Comment extends CommentUser {
  id: number;
  content: string;
  isDeleted: boolean;
  isEdited?: boolean;
  createdAt: string;
  parentId: null;
  likeCount?: number;
  isLikedByMe?: boolean;
  replies: CommentReply[];
}

const QUICK_EMOJIS = ["❤️", "😍", "😂", "🔥", "👍", "👏", "🙌", "😊"];

function timeAgo(dateStr: string): string {
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

interface CommentItemProps {
  comment: Comment | CommentReply;
  isReply?: boolean;
  onReply?: (commentId: number, userName: string) => void;
  onDelete: (commentId: number) => void;
  onBlock?: (userId: number, userName: string) => void;
  onEdit?: (comment: Comment | CommentReply) => void;
  onLike?: (comment: Comment | CommentReply) => void;
  currentUserId?: number;
  isAdmin?: boolean;
}

function CommentItem({ comment, isReply = false, onReply, onDelete, onBlock, onEdit, onLike, currentUserId, isAdmin }: CommentItemProps) {
  const { t } = useTranslation();
  const canDelete = !comment.isDeleted && (comment.userId === currentUserId || isAdmin);
  const canEdit = !comment.isDeleted && comment.userId === currentUserId;
  const canBlock = isAdmin && comment.userId !== currentUserId && !comment.isDeleted;
  const liked = !!comment.isLikedByMe;
  return (
    <div className={`flex gap-2.5 ${isReply ? "ml-8 mt-2" : ""} border-b border-border/50 pb-3`}>
      <Link href={`/profile/${comment.userId}`} className="flex-shrink-0 mt-0.5">
        <Avatar className="h-9 w-9">
          <AvatarImage src={comment.userAvatar ?? undefined} />
          <AvatarFallback className="text-xs bg-primary text-primary-foreground font-bold">{comment.userName?.[0] ?? "?"}</AvatarFallback>
        </Avatar>
      </Link>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <Link href={`/profile/${comment.userId}`}><span className="text-sm font-semibold text-foreground hover:text-primary">{comment.userName}</span></Link>
          {comment.isVerifiedBuyer ? (
            <span className="inline-flex items-center gap-0.5 rounded-md bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
              <BadgeCheck className="h-3 w-3" /> Verified Buyer
            </span>
          ) : comment.userIsVerified ? (
            <BadgeCheck className="h-3.5 w-3.5 text-primary flex-shrink-0" />
          ) : null}
          <div className="flex-1" />
          {!comment.isDeleted && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="text-muted-foreground hover:text-foreground transition-colors p-1" aria-label="More">
                  <MoreVertical className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                {canEdit && onEdit && (
                  <DropdownMenuItem onClick={() => onEdit(comment)}>Edit</DropdownMenuItem>
                )}
                {canDelete && (
                  <DropdownMenuItem
                    className="text-destructive"
                    onClick={() => {
                      if (window.confirm("Delete this comment?")) onDelete(comment.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-2" />{t("buttons.delete")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => void navigator.clipboard?.writeText(comment.content)}>
                  Copy text
                </DropdownMenuItem>
                {canBlock && (
                  <DropdownMenuItem className="text-orange-600 dark:text-orange-400" onClick={() => onBlock?.(comment.userId, comment.userName)}>
                    <Ban className="h-3.5 w-3.5 mr-2" />Bloke itilizatè
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <p className={`text-sm leading-relaxed ${comment.isDeleted ? "text-muted-foreground italic" : "text-foreground"} break-words`}>
          {comment.isDeleted ? t("comments.deleted") : comment.content}
        </p>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="text-xs text-muted-foreground">{timeAgo(comment.createdAt)}</span>
          {comment.isEdited ? <span className="text-xs italic text-muted-foreground">Edited</span> : null}
          {!comment.isDeleted && onLike && (
            <button
              type="button"
              onClick={() => onLike(comment)}
              className={`text-xs font-semibold inline-flex items-center gap-1 ${liked ? "text-orange-500" : "text-muted-foreground hover:text-primary"}`}
            >
              👍 {comment.likeCount ?? 0}
            </button>
          )}
          {!comment.isDeleted && !isReply && onReply && (
            <button type="button" onClick={() => onReply(comment.id, comment.userName)} className="text-xs font-semibold text-muted-foreground hover:text-primary transition-colors">
              {t("buttons.reply")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CommentsSection({ listingId }: { listingId: number }) {
  const { user, token } = useAuth();
  const { toast } = useToast();
  const { isRestricted } = useRestriction();
  const { t } = useTranslation();
  const isAdmin = !!(user as any)?.isAdmin || !!(user as any)?.isSuperAdmin;
  const [comments, setComments] = useState<Comment[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<{ id: number; name: string } | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [blockTarget, setBlockTarget] = useState<{ userId: number; userName: string } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const loadComments = async (force = false) => {
    if (loaded && !force) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/listings/${listingId}/comments?limit=50`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const data = await res.json();
      const list = Array.isArray(data) ? data : Array.isArray(data.comments) ? data.comments : [];
      setComments(list);
      setLoaded(true);
    } catch {
      toast({ title: "Failed to load comments", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  // Auto-load comments on mount
  useEffect(() => { loadComments(); }, [listingId]);

  const handleReply = (commentId: number, userName: string) => {
    setReplyTo({ id: commentId, name: userName });
    setTimeout(() => textareaRef.current?.focus(), 100);
  };

  const cancelReply = () => setReplyTo(null);

  const submit = async () => {
    if (!text.trim()) return;
    if (!user) { toast({ title: "Sign in to comment", variant: "destructive" }); return; }
    if (isRestricted) { toast({ title: "Fonksyon sa a limite sou kont ou kounye a. Tanpri respekte règ platfòm nan.", variant: "destructive" }); return; }
    setSubmitting(true);
    try {
      if (editingId) {
        const res = await fetch(`/api/comments/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ content: text.trim() }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          toast({ title: d.error ?? "Failed to edit", variant: "destructive" });
          return;
        }
        const updated = await res.json();
        setComments((prev) =>
          prev.map((c) => {
            if (c.id === editingId) return { ...c, content: updated.content, isEdited: true };
            return {
              ...c,
              replies: c.replies.map((r) =>
                r.id === editingId ? { ...r, content: updated.content, isEdited: true } : r,
              ),
            };
          }),
        );
        setEditingId(null);
        setText("");
        return;
      }
      const res = await fetch(`/api/listings/${listingId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ content: text.trim(), parentId: replyTo?.id }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast({ title: d.error ?? "Failed to post", variant: "destructive" });
        return;
      }
      const newComment = await res.json();
      if (replyTo) {
        setComments(prev => prev.map(c => c.id === replyTo.id ? { ...c, replies: [...c.replies, newComment] } : c));
      } else {
        setComments(prev => [{ ...newComment, replies: [] }, ...prev]);
      }
      setText("");
      setReplyTo(null);
    } catch {
      toast({ title: "Failed to post comment", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const likeComment = async (comment: Comment | CommentReply) => {
    if (!token) {
      toast({ title: "Sign in to like", variant: "destructive" });
      return;
    }
    const liked = !!comment.isLikedByMe;
    try {
      const res = await fetch(`/api/comments/${comment.id}/like`, {
        method: liked ? "DELETE" : "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error ?? "Failed", variant: "destructive" });
        return;
      }
      setComments((prev) =>
        prev.map((c) => {
          if (c.id === comment.id) {
            return { ...c, likeCount: data.likeCount, isLikedByMe: data.isLikedByMe };
          }
          return {
            ...c,
            replies: c.replies.map((r) =>
              r.id === comment.id
                ? { ...r, likeCount: data.likeCount, isLikedByMe: data.isLikedByMe }
                : r,
            ),
          };
        }),
      );
    } catch {
      toast({ title: "Failed to update like", variant: "destructive" });
    }
  };

  const deleteComment = async (commentId: number) => {
    try {
      await fetch(`/api/comments/${commentId}`, { method: "DELETE", headers: { "Authorization": `Bearer ${token}` } });
      setComments(prev => prev.map(c => {
        if (c.id === commentId) return { ...c, content: "[deleted]", isDeleted: true };
        return { ...c, replies: c.replies.map(r => r.id === commentId ? { ...r, content: "[deleted]", isDeleted: true } : r) };
      }));
    } catch {
      toast({ title: "Failed to delete", variant: "destructive" });
    }
  };

  const totalCount = comments.length + comments.reduce((acc, c) => acc + c.replies.length, 0);

  return (
    <div className="mt-6">
      {/* Section header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-primary" />
          <span className="text-sm font-bold text-foreground">
            {t("comments.comments")}
          </span>
          {loaded && totalCount > 0 && (
            <span className="rounded-full bg-primary/10 text-primary text-xs font-bold px-2 py-0.5">
              {totalCount}
            </span>
          )}
        </div>
      </div>

      {/* Loading skeletons */}
      {loading && (
        <div className="space-y-3 mb-4">
          {[1, 2].map(i => (
            <div key={i} className="flex gap-2.5 animate-pulse">
              <div className="w-7 h-7 rounded-full bg-muted flex-shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-muted rounded-full w-24" />
                <div className="h-8 bg-muted rounded-2xl w-full" />
              </div>
            </div>
          ))}
        </div>
      )}

      {loaded && (
        <>
          <div className="flex gap-2 overflow-x-auto pb-2 mb-3" data-testid="comment-quick-emojis">
            {QUICK_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                className="h-9 w-9 rounded-full bg-secondary text-base flex items-center justify-center shrink-0"
                onClick={() => setText((prev) => insertEmojiAtCursor(textareaRef.current, prev, e))}
              >
                {e}
              </button>
            ))}
          </div>

          {/* Comment input */}
          {user ? (
            isRestricted ? (
              <RestrictionBanner action="comment" />
            ) : (
            <div className="flex gap-1.5 items-end mb-4">
              <Avatar className="h-8 w-8 flex-shrink-0 mb-0.5">
                <AvatarImage src={user.avatar ?? undefined} />
                <AvatarFallback className="text-xs bg-primary text-primary-foreground font-bold">{user.name[0]}</AvatarFallback>
              </Avatar>
              <EmojiPickerButton
                onEmojiSelect={(emoji) =>
                  setText(prev => insertEmojiAtCursor(textareaRef.current, prev, emoji))
                }
              />
              <div className="flex-1 relative">
                {(replyTo || editingId) && (
                  <div className="flex items-center gap-1.5 mb-1 text-xs text-muted-foreground">
                    <Reply className="h-3 w-3" />
                    <span>{editingId ? "Editing comment" : t("comments.replyTo", { name: replyTo?.name })}</span>
                    <button
                      onClick={() => {
                        cancelReply();
                        setEditingId(null);
                        if (editingId) setText("");
                      }}
                      className="ml-1 text-muted-foreground hover:text-foreground font-semibold text-xs"
                    >
                      ✕
                    </button>
                  </div>
                )}
                <div className="relative">
                  <Textarea
                    ref={textareaRef}
                    placeholder={replyTo ? t("comments.postComment", { name: replyTo.name }) : "Write a comment..."}
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
                    rows={1}
                    className="resize-none pr-10 py-2.5 rounded-2xl text-sm min-h-[40px] bg-secondary border-0 focus:ring-1 focus:ring-primary"
                    maxLength={1000}
                    data-testid="input-comment"
                  />
                  <Button
                    size="icon"
                    className="absolute right-1.5 bottom-1.5 h-8 w-8 rounded-full bg-orange-500 hover:bg-orange-600 text-white"
                    onClick={submit}
                    disabled={!text.trim() || submitting}
                    data-testid="button-submit-comment"
                  >
                    {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <SendHorizontal className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
            </div>
            )
          ) : (
            <Link href="/auth/login">
              <div className="flex items-center gap-2 p-3 bg-secondary rounded-2xl cursor-pointer hover:bg-accent transition-colors mb-4">
                <MessageCircle className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">{t("comments.signInToComment")}</span>
              </div>
            </Link>
          )}

          {/* Comment list */}
          <div className="space-y-3 mb-4">
            {comments.length === 0 && (
              <div className="text-center py-6 text-muted-foreground">
                <MessageCircle className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p className="text-sm">{t("comments.noComments")}</p>
              </div>
            )}
            {comments.map(comment => (
              <div key={comment.id}>
                <CommentItem
                  comment={comment}
                  onReply={handleReply}
                  onDelete={deleteComment}
                  onLike={likeComment}
                  onEdit={(c) => {
                    setEditingId(c.id);
                    setReplyTo(null);
                    setText(c.content);
                    setTimeout(() => textareaRef.current?.focus(), 50);
                  }}
                  onBlock={(uid, uname) => setBlockTarget({ userId: uid, userName: uname })}
                  currentUserId={user?.id}
                  isAdmin={isAdmin}
                />
                {comment.replies.map(reply => (
                  <CommentItem
                    key={reply.id}
                    comment={reply as unknown as Comment}
                    isReply
                    onDelete={deleteComment}
                    onLike={likeComment}
                    onEdit={(c) => {
                      setEditingId(c.id);
                      setReplyTo(null);
                      setText(c.content);
                      setTimeout(() => textareaRef.current?.focus(), 50);
                    }}
                    onBlock={(uid, uname) => setBlockTarget({ userId: uid, userName: uname })}
                    currentUserId={user?.id}
                    isAdmin={isAdmin}
                  />
                ))}
              </div>
            ))}
          </div>
        </>
      )}

      {blockTarget && (
        <AdminBlockModal
          targetUserId={blockTarget.userId}
          targetUserName={blockTarget.userName}
          isOpen={!!blockTarget}
          onClose={() => setBlockTarget(null)}
        />
      )}
    </div>
  );
}
