import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/contexts/auth";
import {
  fetchWholesaleQuotation,
  formatMoney,
  respondWholesaleQuotation,
  sendWholesalePaymentRequest,
} from "@/lib/wholesaleApi";

export default function WholesaleQuoteDetail() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [, params] = useRoute("/wholesale/quotes/:id");
  const id = Number(params?.id);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changeNote, setChangeNote] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);

  const load = async () => {
    if (!Number.isFinite(id) || id <= 0) return;
    try {
      setData(await fetchWholesaleQuotation(id));
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Failed to load quotation");
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  const quote = data?.quotation;
  const isBuyer = user?.id === quote?.buyerId;
  const isSeller = user?.id === quote?.sellerId;

  const onRespond = async (action: "accept" | "decline" | "request_changes") => {
    if (!quote || busy) return;
    if (action === "accept" && !acceptTerms) {
      setError("Accept the Wholesale Terms & Conditions first.");
      return;
    }
    setBusy(true);
    try {
      await respondWholesaleQuotation(quote.id, {
        action,
        note: changeNote,
        acceptTerms: action === "accept" ? acceptTerms : undefined,
        expectedVersion: action === "accept" ? quote.version : undefined,
      });
      await load();
    } catch (e: any) {
      setError(e?.message || "Action failed");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const onPaymentRequest = async () => {
    if (!quote || busy) return;
    setBusy(true);
    try {
      const result = await sendWholesalePaymentRequest(quote.id);
      await load();
      if (result?.paymentRequest?.id) {
        window.location.href = `/wholesale/payments/${result.paymentRequest.id}`;
      }
    } catch (e: any) {
      setError(e?.message || "Could not send payment request");
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={quote?.publicRef || t("wholesale.quoteTitle", { defaultValue: "Quotation" })}
        subtitle={t("wholesale.quoteManageSubtitle", {
          defaultValue: "Negotiate, accept, and request payment in chat.",
        })}
      >
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}
        {!quote ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold uppercase tracking-wide text-[hsl(152,45%,32%)]">
                  {quote.status}
                </p>
                <p className="text-xs text-muted-foreground">v{quote.version}</p>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {quote.sellerName} → {quote.buyerName}
              </p>
              <ul className="mt-4 space-y-3">
                {quote.items?.map((it: any) => (
                  <li key={it.id} className="flex gap-3">
                    {it.imageUrl ? (
                      <img src={it.imageUrl} alt="" className="h-14 w-14 rounded-lg object-cover" />
                    ) : (
                      <div className="h-14 w-14 rounded-lg bg-muted" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{it.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {it.quantity} × {formatMoney(it.unitPrice, quote.currency)}
                      </p>
                    </div>
                    <p className="text-sm font-bold">{formatMoney(it.lineSubtotal, quote.currency)}</p>
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-1 border-t border-border/60 pt-3 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatMoney(quote.subtotal, quote.currency)}</span></div>
                <div className="flex justify-between"><span>Discount</span><span>−{formatMoney(quote.discountAmount, quote.currency)}</span></div>
                <div className="flex justify-between"><span>Shipping</span><span>{formatMoney(quote.shippingCost, quote.currency)}</span></div>
                <div className="flex justify-between"><span>Tax</span><span>{formatMoney(quote.taxAmount, quote.currency)}</span></div>
                <div className="flex justify-between text-base font-extrabold text-[hsl(152,55%,28%)]">
                  <span>Total</span>
                  <span>{formatMoney(quote.total, quote.currency)}</span>
                </div>
              </div>
              {quote.expiresAt && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Expires {new Date(quote.expiresAt).toLocaleString()}
                </p>
              )}
              {quote.commercialTerms && (
                <p className="mt-3 whitespace-pre-wrap text-xs text-muted-foreground">{quote.commercialTerms}</p>
              )}
            </div>

            {isBuyer && (quote.status === "pending" || quote.status === "change_requested") && (
              <div className="space-y-3 rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={acceptTerms}
                    onChange={(e) => setAcceptTerms(e.target.checked)}
                    className="mt-1"
                  />
                  <span>
                    I accept the{" "}
                    <Link href="/wholesale/terms" className="font-semibold underline">
                      Wholesale Terms & Conditions
                    </Link>{" "}
                    <span className="text-muted-foreground">(legal review flagged)</span>
                  </span>
                </label>
                <textarea
                  value={changeNote}
                  onChange={(e) => setChangeNote(e.target.value)}
                  placeholder="Change request or decline reason"
                  className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || !acceptTerms}
                    onClick={() => void onRespond("accept")}
                    className="h-11 rounded-xl bg-[hsl(152,55%,28%)] px-4 text-sm font-bold text-white disabled:opacity-60"
                  >
                    Accept Quote
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRespond("request_changes")}
                    className="h-11 rounded-xl border border-border px-4 text-sm font-bold"
                  >
                    Request Changes
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRespond("decline")}
                    className="h-11 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700"
                  >
                    Decline Quote
                  </button>
                </div>
              </div>
            )}

            {isSeller && quote.status === "accepted" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onPaymentRequest()}
                className="h-12 w-full rounded-xl bg-[hsl(24,95%,45%)] text-sm font-bold text-white disabled:opacity-60"
              >
                Send Payment Request
              </button>
            )}

            {quote.conversationId && (
              <Link href={`/messages/${quote.conversationId}`} className="inline-block text-sm font-semibold underline">
                Open conversation
              </Link>
            )}

            {Array.isArray(data?.versions) && data.versions.length > 0 && (
              <div className="rounded-2xl border border-border/70 p-4">
                <h3 className="text-sm font-bold">Version history</h3>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {data.versions.map((v: any) => (
                    <li key={v.id}>
                      v{v.version} · {v.changeNote || "Snapshot"} · {new Date(v.createdAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
