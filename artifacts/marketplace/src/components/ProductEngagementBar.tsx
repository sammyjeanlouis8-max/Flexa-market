/**
 * Web PDP engagement: like / dislike / comments / verified rating.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ThumbsDown, ThumbsUp, MessageCircle, Star } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/contexts/auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import CommentsSection from "@/components/CommentsSection";

type Engagement = {
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  ratingAvg: number;
  ratingCount: number;
  myReaction: "like" | "dislike" | null;
  myRating: number | null;
  canRate: boolean;
  distributionPct: Record<string, number>;
  likeCountLabel?: string;
  dislikeCountLabel?: string;
  commentCountLabel?: string;
};

function formatCompact(n: number) {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

export default function ProductEngagementBar({ listingId }: { listingId: number }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [showComments, setShowComments] = useState(false);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState("");

  const { data } = useQuery<Engagement>({
    queryKey: ["/api/listings", listingId, "engagement"],
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener("abort", onAbort, { once: true });
      }
      const timer = setTimeout(() => controller.abort(), 8_000);
      try {
        const res = await fetch(`/api/listings/${listingId}/engagement`, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) {
          // Optional chrome — treat missing/undeployed route as empty counts.
          if (res.status === 404 || res.status === 501 || res.status === 502) {
            return {
              likeCount: 0,
              dislikeCount: 0,
              commentCount: 0,
              ratingAvg: 0,
              ratingCount: 0,
              myReaction: null,
              myRating: null,
              canRate: false,
              distributionPct: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
            } satisfies Engagement;
          }
          throw new Error("Failed");
        }
        return res.json();
      } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener("abort", onAbort);
      }
    },
    retry: 1,
    staleTime: 60_000,
  });

  const reactMut = useMutation({
    mutationFn: async (reaction: "like" | "dislike" | null) => {
      const res = await fetch(`/api/listings/${listingId}/reactions`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reaction }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed");
      return body;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/listings", listingId, "engagement"] }),
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const rateMut = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/listings/${listingId}/ratings`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: stars, comment: ratingComment }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Failed");
      return body;
    },
    onSuccess: () => {
      toast({ title: "Rating saved" });
      qc.invalidateQueries({ queryKey: ["/api/listings", listingId, "engagement"] });
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const eng = data;
  const onReact = (r: "like" | "dislike") => {
    if (!user) {
      toast({ title: "Sign in to react", variant: "destructive" });
      return;
    }
    const next = eng?.myReaction === r ? null : r;
    reactMut.mutate(next);
  };

  return (
    <div className="space-y-3" data-testid="product-engagement-bar">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={eng?.myReaction === "like" ? "default" : "outline"}
          size="sm"
          className="gap-1.5"
          onClick={() => onReact("like")}
          data-testid="product-like"
        >
          <ThumbsUp className="h-4 w-4" />
          {formatCompact(eng?.likeCount ?? 0)}
        </Button>
        <Button
          type="button"
          variant={eng?.myReaction === "dislike" ? "destructive" : "outline"}
          size="sm"
          className="gap-1.5"
          onClick={() => onReact("dislike")}
          data-testid="product-dislike"
        >
          <ThumbsDown className="h-4 w-4" />
          {formatCompact(eng?.dislikeCount ?? 0)}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => setShowComments((v) => !v)}
          data-testid="product-comments"
        >
          <MessageCircle className="h-4 w-4" />
          {formatCompact(eng?.commentCount ?? 0)}
        </Button>
        <div className="inline-flex items-center gap-1.5 text-sm text-muted-foreground" data-testid="product-rating">
          <Star className="h-4 w-4 text-amber-500" />
          <span className="font-semibold text-foreground">
            {eng && eng.ratingAvg > 0 ? eng.ratingAvg.toFixed(1) : "—"}
          </span>
          <span>({formatCompact(eng?.ratingCount ?? 0)})</span>
        </div>
      </div>

      {eng && eng.ratingCount > 0 ? (
        <div className="rounded-lg border p-3 space-y-1.5" data-testid="rating-distribution">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Rating distribution
          </p>
          {[5, 4, 3, 2, 1].map((s) => (
            <div key={s} className="flex items-center gap-2 text-xs">
              <span className="w-8">{s}★</span>
              <div className="h-2 flex-1 rounded bg-muted overflow-hidden">
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${eng.distributionPct?.[String(s)] ?? 0}%` }}
                />
              </div>
              <span className="w-10 text-right text-muted-foreground">
                {eng.distributionPct?.[String(s)] ?? 0}%
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {eng?.canRate || eng?.myRating ? (
        <div className="rounded-lg border p-3 space-y-2">
          <p className="text-sm font-semibold">Verified purchase rating</p>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((s) => (
              <button key={s} type="button" onClick={() => setStars(s)} aria-label={`${s} stars`}>
                <Star
                  className={`h-6 w-6 ${s <= stars ? "fill-amber-500 text-amber-500" : "text-muted-foreground"}`}
                />
              </button>
            ))}
          </div>
          <Textarea
            value={ratingComment}
            onChange={(e) => setRatingComment(e.target.value)}
            placeholder="Optional comment"
            rows={2}
          />
          <Button type="button" size="sm" onClick={() => rateMut.mutate()} disabled={rateMut.isPending}>
            {eng?.myRating ? "Update rating" : "Submit rating"}
          </Button>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Star ratings require a delivered purchase. Anyone can comment, like, or dislike.
        </p>
      )}

      {showComments ? (
        <div className="rounded-lg border p-3" data-testid="product-comments-panel">
          <CommentsSection listingId={listingId} />
        </div>
      ) : null}
    </div>
  );
}
