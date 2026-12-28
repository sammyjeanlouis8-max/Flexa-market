import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleSellerReviews,
  replyWholesaleReview,
} from "@/lib/wholesaleApi";

export default function WholesaleSellerReviews() {
  const { t } = useTranslation();
  const [reviews, setReviews] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const load = async () => {
    try {
      setReviews(await fetchWholesaleSellerReviews());
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Failed");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onReply = async (id: number) => {
    const reply = String(drafts[id] || "").trim();
    if (!reply) return;
    setBusyId(id);
    try {
      await replyWholesaleReview(id, reply);
      await load();
    } catch (e: any) {
      setError(e?.message || "Reply failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.reviewsTitle", { defaultValue: "Reviews" })}
        subtitle={t("wholesale.reviewsLiveBody", {
          defaultValue: "Buyer reviews from delivered paid orders appear here.",
        })}
      >
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        {reviews.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noReviewsYet", { defaultValue: "No reviews yet" })}
            body={t("wholesale.reviewsLiveBody", {
              defaultValue: "Buyer reviews from delivered paid orders appear here.",
            })}
          />
        ) : (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]"
              >
                <p className="text-sm font-bold">
                  {r.overallRating}/5 · order #{r.orderId}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{r.comment || "—"}</p>
                {r.ownerReply ? (
                  <p className="mt-2 text-xs">
                    <span className="font-semibold">
                      {t("wholesale.ownerReply", { defaultValue: "Seller reply" })}:
                    </span>{" "}
                    {r.ownerReply}
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    <textarea
                      value={drafts[r.id] || ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
                      rows={2}
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                      placeholder={t("wholesale.ownerReply", { defaultValue: "Seller reply" })}
                    />
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => void onReply(r.id)}
                      className="h-10 rounded-xl bg-[#105D33] px-4 text-xs font-bold text-white disabled:opacity-60"
                    >
                      {t("wholesale.replyToReview", { defaultValue: "Reply" })}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
