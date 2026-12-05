import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  checkoutWholesalePayment,
  fetchWholesalePaymentMethods,
  fetchWholesalePaymentRequest,
  formatMoney,
} from "@/lib/wholesaleApi";

export default function WholesalePaymentCheckout() {
  const [, params] = useRoute("/wholesale/payments/:id");
  const id = Number(params?.id);
  const [payment, setPayment] = useState<any>(null);
  const [methods, setMethods] = useState<string[]>(["stripe"]);
  const [method, setMethod] = useState<"stripe" | "fm_card">("stripe");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(id)) return;
    void (async () => {
      try {
        const pr = await fetchWholesalePaymentRequest(id);
        setPayment(pr);
        const pm = await fetchWholesalePaymentMethods();
        const allowed = (pr.platformAllowedMethods || pr.allowedMethods || pm.methods || ["stripe"]) as string[];
        setMethods(allowed);
        setMethod(allowed.includes("stripe") ? "stripe" : (allowed[0] as any));
      } catch (e: any) {
        setError(e?.message || "Failed to load payment request");
      }
    })();
  }, [id]);

  const onPay = async () => {
    if (!payment || busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await checkoutWholesalePayment(payment.id, { method, acceptTerms });
      setResult(data);
      if (data.method === "fm_card" && data.orderId) {
        window.location.href = `/wholesale/orders/${data.orderId}`;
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
              disabled={busy || payment.status !== "pending"}
              onClick={() => void onPay()}
              className="h-12 w-full rounded-xl bg-[hsl(24,95%,45%)] text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? "Processing…" : "Pay Now"}
            </button>

            {result?.clientSecret && (
              <div className="rounded-xl border border-border/70 bg-muted/40 p-3 text-xs">
                <p className="font-semibold">Stripe PaymentIntent ready</p>
                <p className="mt-1 break-all">PI: {result.paymentIntentId}</p>
                <p className="mt-2 text-muted-foreground">
                  {result.settlementNote ||
                    "Complete card confirmation with Stripe Elements / Payment Sheet. Order confirms only after verified webhook."}
                </p>
                <p className="mt-2">Connect ready: {String(!!result.connectReady)}</p>
              </div>
            )}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
