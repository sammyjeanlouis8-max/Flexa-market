import { useState } from "react";
import {
  useMutation,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Bookmark, Heart, MessageCircle, Share2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { useAuth } from "@/contexts/auth";
import {
  addWholesaleFavorite,
  removeWholesaleFavorite,
  wholesaleFavoriteIds,
  blockWholesaleAuthor,
  wholesaleDiscussion,
  type DiscussionAction,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

export function FavoriteButton({
  product,
  compact = false,
}: {
  product: WholesaleProduct;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const client = useQueryClient();
  const country = user?.country || product.country || "";
  const key = ["wholesale-favorites", user?.id, country];
  const favorites = useQuery({
    queryKey: key,
    queryFn: () => wholesaleFavoriteIds(country),
    enabled: !!user,
    staleTime: 0,
    retry: false,
  });
  const saved = favorites.data?.includes(product.id) ?? false;
  const mutation = useMutation({
    mutationFn: () =>
      saved
        ? removeWholesaleFavorite(product.id)
        : addWholesaleFavorite(product.id),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const Icon = compact ? Heart : Bookmark;
  const label = t("wholesale.favoritesTitle");
  const style =
    "inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-full bg-white text-emerald-800 shadow-sm disabled:opacity-60";
  if (!user)
    return (
      <Link className={style} aria-label={label} href="/auth/login">
        <Icon size={18} />
      </Link>
    );
  if (favorites.isError || mutation.isError)
    return (
      <button
        className={style}
        onClick={() => {
          mutation.reset();
          void favorites.refetch();
        }}
      >
        {t("wholesale.wholesale_retry")}
      </button>
    );
  return (
    <button
      className={style}
      aria-label={label}
      title={label}
      aria-pressed={saved}
      disabled={favorites.isFetching || mutation.isPending}
      onClick={() => mutation.mutate()}
    >
      <Icon size={18} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}

export function WholesaleProductActions({
  product,
  isOwner = false,
}: {
  product: WholesaleProduct;
  isOwner?: boolean;
}) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const country = product.country || "";
  const client = useQueryClient();
  const key = ["wholesale-social", product.id, country, user?.id];
  const feed = useInfiniteQuery({
    queryKey: key,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      wholesaleDiscussion(product.id, country, pageParam),
    getNextPageParam: (page) => page.next ?? undefined,
    retry: false,
  });
  const first = feed.data?.pages[0];
  const change = useMutation({
    mutationFn: (action: DiscussionAction) =>
      wholesaleDiscussion(product.id, country, 0, action),
    onSuccess: async (page, action) => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, { pages: [page], pageParams: [0] });
      if (action.action === "report") setNotice(t("wholesale.reportSent"));
      if (action.action === "comment") setDraft("");
    },
  });
  const block = useMutation({
    mutationFn: blockWholesaleAuthor,
    onSuccess: async () => {
      setNotice(t("wholesale.authorBlocked"));
      await client.invalidateQueries({ queryKey: ["wholesale-social"] });
    },
    onError: () => setNotice(t("wholesale.wholesale_socialError")),
  });
  const busy = change.isPending || feed.isFetching || block.isPending;
  async function share() {
    setNotice("");
    try {
      const url = `${window.location.origin}/api/og/wholesale/${product.id}`;
      if (navigator.share) await navigator.share({ title: product.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice(t("wholesale.linkCopied"));
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        setNotice(t("wholesale.wholesale_socialError"));
    }
  }
  const button =
    "inline-flex min-h-10 items-center gap-1.5 font-semibold disabled:opacity-60";
  const like = (
    <>
      <Heart size={17} fill={first?.liked ? "currentColor" : "none"} />
      {first?.likes} {t("wholesale.wholesale_socialLike")}
    </>
  );
  return (
    <section className="space-y-3 rounded-xl border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!isOwner ? <FavoriteButton product={product} /> : null}
        {first &&
          (user ? (
            <button
              className={button}
              disabled={busy}
              aria-pressed={first.liked}
              onClick={() =>
                change.mutate({ action: first.liked ? "unlike" : "like" })
              }
            >
              {like}
            </button>
          ) : (
            <Link className={button} href="/auth/login">
              {like}
            </Link>
          ))}
        {first && (
          <button
            className={button}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <MessageCircle size={17} />
            {t("wholesale.wholesale_socialComments")} ({first.count})
          </button>
        )}
        <button className={button} onClick={share}>
          <Share2 size={17} />
          {t("wholesale.wholesale_socialShare")}
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {(feed.isError || change.isError) && (
        <p role="alert">
          {t("wholesale.wholesale_socialError")}{" "}
          <button
            className="underline"
            onClick={() => {
              change.reset();
              void feed.refetch();
            }}
          >
            {t("wholesale.wholesale_retry")}
          </button>
        </p>
      )}
      {open && first && (
        <>
          {user ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && draft.trim())
                  change.mutate({ action: "comment", body: draft.trim() });
              }}
            >
              <input
                maxLength={500}
                value={draft}
                disabled={change.isPending}
                onChange={(e) => setDraft(e.target.value)}
                aria-label={t("wholesale.wholesale_socialAddComment")}
                placeholder={t("wholesale.wholesale_socialAddComment")}
                className="min-w-0 flex-1 rounded-lg border bg-transparent px-3"
              />
              <button className={button} disabled={busy || !draft.trim()}>
                {t("wholesale.wholesale_socialPost")}
              </button>
            </form>
          ) : (
            <Link href="/auth/login" className="underline">
              {t("wholesale.wholesale_socialAddComment")}
            </Link>
          )}
          {!first.count && <p>{t("wholesale.wholesale_socialNoComments")}</p>}
          {feed.data?.pages
            .flatMap((page) => page.comments)
            .map((comment) => (
              <div
                key={comment.id}
                className="border-t pt-2 [overflow-wrap:anywhere]"
              >
                <strong>{comment.user.name}</strong>
                <p className="whitespace-pre-wrap">{comment.body}</p>
                {user && user.id !== comment.user.id && (
                  <div className="flex flex-wrap gap-x-4 text-xs font-semibold text-red-700">
                    <button disabled={busy} className="min-h-10" onClick={() => {
                      if (window.confirm(t("wholesale.reportComment") + " ?"))
                        change.mutate({ action: "report", commentId: comment.id });
                    }}>{t("wholesale.reportComment")}</button>
                    <button disabled={busy} className="min-h-10" onClick={() => {
                      if (window.confirm(t("wholesale.blockAuthor") + " ?")) block.mutate(comment.user.id);
                    }}>{t("wholesale.blockAuthor")}</button>
                  </div>
                )}
                {user && comment.canDelete && (
                  <button
                    className="text-red-600"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          t("wholesale.wholesale_socialDeleteConfirm"),
                        )
                      )
                        change.mutate({
                          action: "delete",
                          commentId: comment.id,
                        });
                    }}
                  >
                    {t("wholesale.wholesale_socialDelete")}
                  </button>
                )}
              </div>
            ))}
          {feed.hasNextPage && (
            <button
              className={button}
              disabled={busy}
              onClick={() => void feed.fetchNextPage()}
            >
              {t("wholesale.moreComments")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
