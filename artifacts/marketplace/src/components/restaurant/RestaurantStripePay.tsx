import { useMemo, useRef, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { useTranslation } from "react-i18next";
import { getStripePromise } from "@/lib/stripeBrowser";

function PayForm({
  onPaid,
  onFailed,
}: {
  onPaid: () => void;
  onFailed?: (message: string) => void;
}) {
  const { t } = useTranslation();
  const stripe = useStripe();
  const elements = useElements();
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      const { error: err, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/restaurant/my-orders?paid=1`,
        },
        redirect: "if_required",
      });
      if (err) {
        const message = err.message || "Payment failed";
        setError(message);
        onFailed?.(message);
        return;
      }
      const status = paymentIntent?.status;
      if (status === "succeeded") {
        onPaid();
        return;
      }
      if (status === "processing") {
        setError(t("restaurant.paymentProcessing", { defaultValue: "Payment is processing. Your cart is kept until it is confirmed." }));
        return;
      }
      const message = t("restaurant.paymentIncomplete", {
        defaultValue: "Payment was not confirmed. Your cart is preserved.",
      });
      setError(message);
      onFailed?.(message);
    } catch {
      const message = t("restaurant.paymentIncomplete", {
        defaultValue: "Payment was not confirmed. Your cart is preserved.",
      });
      setError(message);
      onFailed?.(message);
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3" data-testid="restaurant-stripe-pay">
      <PaymentElement />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="w-full rounded-2xl bg-[hsl(152,55%,28%)] py-3 text-sm font-extrabold text-white disabled:opacity-60"
      >
        {busy
          ? t("common.loading", { defaultValue: "Loading…" })
          : t("checkout.confirmPayment", { defaultValue: "Confirm payment" })}
      </button>
    </form>
  );
}

/** Payment Element for restaurant PaymentIntent client secrets (not Checkout Session). */
export function RestaurantStripePay({
  clientSecret,
  publishableKey,
  onPaid,
  onFailed,
}: {
  clientSecret: string;
  publishableKey: string;
  onPaid: () => void;
  onFailed?: (message: string) => void;
}) {
  const stripePromise = useMemo(() => getStripePromise(publishableKey), [publishableKey]);
  const options = useMemo(() => ({ clientSecret }), [clientSecret]);

  return (
    <div className="rounded-2xl border border-black/5 bg-white p-4 shadow-sm">
      <Elements stripe={stripePromise} options={options}>
        <PayForm onPaid={onPaid} onFailed={onFailed} />
      </Elements>
    </div>
  );
}
