import { useEffect, useState } from "react";
import { useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsStoreReviews,
  replyToAutopartsReview,
  type AutopartsReview,
} from "@/lib/autopartsApi";

export default function AutopartsMerchantReviewsPage() {
  const [, params] = useRoute("/autoparts/merchant/:storeId/reviews");
  const storeId = Number(params?.storeId);
  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell title="Reviews">
        <Body id={storeId} />
      </AutopartsShell>
    </AutopartsPageGate>
  );
}

function Body({ id }: { id: number }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<AutopartsReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [replyDraft, setReplyDraft] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);

  const load = () =>
    fetchAutopartsStoreReviews(id)
      .then((list) => {
        setRows(list);
        setError(false);
      })
      .catch(() => {
        setRows([]);
        setError(true);
      });

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    let cancelled = false;
    setLoading(true);
    load().finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function reply(reviewId: number) {
    const text = (replyDraft[reviewId] || "").trim();
    if (!text) return;
    setBusy(reviewId);
    try {
      await replyToAutopartsReview(reviewId, text);
      await load();
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>;
  }
  if (error) {
    return <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body="" />;
  }
  if (rows.length === 0) {
    return (
      <AutopartsEmpty
        title={t("autoparts.emptyReviewsTitle", { defaultValue: "No reviews yet" })}
        body={t("autoparts.emptyReviewsBody", { defaultValue: "Customer reviews appear after delivered orders." })}
      />
    );
  }

  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <article key={r.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3">
          <p className="text-sm font-bold">★ {r.overallRating}</p>
          <p className="mt-1 text-sm text-muted-foreground">{r.comment || "—"}</p>
          {r.ownerReply ? (
            <p className="mt-2 rounded-lg bg-[hsl(152,30%,96%)] px-2 py-1.5 text-xs">
              {t("autoparts.ownerReply", { defaultValue: "Reply" })}: {r.ownerReply}
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              <textarea
                value={replyDraft[r.id] || ""}
                onChange={(e) => setReplyDraft((d) => ({ ...d, [r.id]: e.target.value }))}
                rows={2}
                className="w-full rounded-lg border px-2 py-1.5 text-sm"
              />
              <button
                type="button"
                disabled={busy === r.id}
                onClick={() => void reply(r.id)}
                className="rounded-full bg-[hsl(152,45%,32%)] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {t("autoparts.reply", { defaultValue: "Reply" })}
              </button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
