import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { WholesaleStripePay } from "@/components/wholesale/WholesaleStripePay";
import { useAuth } from "@/contexts/auth";
import { fetchStripeConfig } from "@/lib/stripeBrowser";
import {
  checkoutWholesalePayment,
  fetchWholesalePaymentMethods,
  fetchWholesalePaymentRequest,
  formatMoney,
} from "@/lib/wholesaleApi";

export default function WholesalePaymentCheckout() {
  const { user } = useAuth();
  const [, params] = useRoute("/wholesale/payments/:id");
  const id = Number(params?.id);
  const [payment, setPayment] = useState<any>(null);
  const [methods, setMethods] = useState<string[]>(["stripe"]);
  const [method, setMethod] = useState<"stripe" | "fm_card">("stripe");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [paidHint, setPaidHint] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const pr = await fetchWholesalePaymentRequest(id);
    setPayment(pr);
    return pr;
  };

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    void (async () => {
      try {
        const pr = await reload();
        const pm = await fetchWholesalePaymentMethods();
        const allowed = (pr.platformAllowedMethods || pr.allowedMethods || pm.methods || ["stripe"]) as string[];
        const currency = String(pr.currency || "USD").toUpperCase();
        setMethods(currency === "USD" ? allowed : allowed.filter((method) => method !== "fm_card"));
        setMethod(allowed.includes("stripe") ? "stripe" : (allowed[0] as any));
        setError(null);
      } catch (e: any) {
        setError(e?.message || "Failed to load payment request");
      }
    })();
  }, [id]);

  const onPay = async () => {
    if (!payment || busy) return;
    if (!acceptTerms) {
      setError("Accept the Wholesale Terms & Conditions first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await checkoutWholesalePayment(payment.id, { method, acceptTerms });
      if (data.method === "fm_card" && data.orderId) {
        window.location.href = `/wholesale/orders/${data.orderId}`;
        return;
      }
      if (data.clientSecret) {
        const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
        const cfg = await fetchStripeConfig({
          country: user?.country,
          token,
        });
        setClientSecret(data.clientSecret);
        setPublishableKey(cfg.publishableKey);
      } else {
        setError("Stripe client secret missing");
      }
    } catch (e: any) {
      setError(e?.message || "Payment failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell title="Wholesale checkout" subtitle="Secure payment for accepted quotations">
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}
        {!payment ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-border/70 bg-white p-5 dark:bg-[hsl(152,16%,12%)]">
            <p className="text-xs font-bold uppercase tracking-wide text-[hsl(152,45%,32%)]">{payment.publicRef}</p>
            <p className="text-sm text-muted-foreground">Quote {payment.quotationRef}</p>
            <p className="text-3xl font-extrabold">{formatMoney(payment.amount, payment.currency)}</p>
            <p className="text-sm">Status: <strong>{payment.status}</strong></p>

            {!clientSecret && payment.status === "pending" && (
              <>
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase text-muted-foreground">Payment method</p>
                  {methods.includes("stripe") && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="method"
                        checked={method === "stripe"}
                        onChange={() => setMethod("stripe")}
                      />
                      Stripe credit/debit card
                    </label>
                  )}
                  {methods.includes("fm_card") && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="method"
                        checked={method === "fm_card"}
                        onChange={() => setMethod("fm_card")}
                      />
                      FM Card (Haiti website only)
                    </label>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Wallet is not available for wholesale. iOS/Android apps are Stripe-only.
                  </p>
                </div>

                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-1" />
                  <span>
                    I accept the{" "}
                    <Link href="/wholesale/terms" className="font-semibold underline">Wholesale Terms & Conditions</Link>
                  </span>
                </label>

                <button
                  type="button"
                  disabled={busy || !acceptTerms}
                  onClick={() => void onPay()}
                  className="h-12 w-full rounded-xl bg-[hsl(24,95%,45%)] text-sm font-bold text-white disabled:opacity-60"
                  data-testid="wholesale-pay-now"
                >
                  {busy ? "Processing…" : "Pay Now"}
                </button>
              </>
            )}

            {clientSecret && publishableKey && payment.status === "pending" && (
              <WholesaleStripePay
                clientSecret={clientSecret}
                publishableKey={publishableKey}
                returnPath={`/wholesale/payments/${id}?paid=1`}
                onPaid={() => {
                  setPaidHint(true);
                  void reload();
                }}
              />
            )}

            {paidHint && (
              <p className="rounded-lg bg-[hsl(152,35%,96%)] px-3 py-2 text-xs text-[hsl(152,40%,28%)]">
                Card confirmation submitted. Refreshing status from server (webhook may take a moment)…
                {payment.orderId ? (
                  <>
                    {" "}
                    <Link href={`/wholesale/orders/${payment.orderId}`} className="font-semibold underline">
                      Open order
                    </Link>
                  </>
                ) : null}
              </p>
            )}

            {payment.status === "paid" && payment.orderId && (
              <Link
                href={`/wholesale/orders/${payment.orderId}`}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[hsl(152,55%,28%)] px-4 text-sm font-bold text-white"
              >
                View confirmed order
              </Link>
            )}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
