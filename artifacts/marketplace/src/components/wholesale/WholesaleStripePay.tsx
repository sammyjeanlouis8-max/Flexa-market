import { useMemo, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { getStripePromise } from "@/lib/stripeBrowser";

function PayForm({
  onPaid,
  returnPath,
}: {
  onPaid: () => void;
  returnPath: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const { error: err } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}${returnPath}`,
      },
      redirect: "if_required",
    });
    setBusy(false);
    if (err) {
      setError(err.message || "Payment failed");
      return;
    }
    onPaid();
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3" data-testid="wholesale-stripe-pay">
      <PaymentElement />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="w-full rounded-xl bg-[hsl(24,95%,45%)] py-3 text-sm font-extrabold text-white disabled:opacity-60"
      >
        {busy ? "Confirming…" : "Confirm card payment"}
      </button>
      <p className="text-xs text-muted-foreground">
        Order confirms only after Stripe webhook verification — not from this button alone.
      </p>
    </form>
  );
}

/** Stripe Payment Element for wholesale PaymentIntent client secrets. */
export function WholesaleStripePay({
  clientSecret,
  publishableKey,
  returnPath,
  onPaid,
}: {
  clientSecret: string;
  publishableKey: string;
  returnPath: string;
  onPaid: () => void;
}) {
  const stripePromise = useMemo(() => getStripePromise(publishableKey), [publishableKey]);
  const options = useMemo(() => ({ clientSecret }), [clientSecret]);

  return (
    <div className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
      <Elements stripe={stripePromise} options={options}>
        <PayForm onPaid={onPaid} returnPath={returnPath} />
      </Elements>
    </div>
  );
}
