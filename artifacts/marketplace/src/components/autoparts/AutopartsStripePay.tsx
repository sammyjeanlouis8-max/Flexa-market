import { useMemo, useState } from "react";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { useTranslation } from "react-i18next";
import { getStripePromise } from "@/lib/stripeBrowser";

function PayForm({
  onPaid,
  onCancel,
}: {
  onPaid: () => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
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
        return_url: `${window.location.origin}/autoparts/orders?paid=1`,
      },
      redirect: "if_required",
    });
    setBusy(false);
    if (err) {
      setError(err.message || t("autoparts.paymentFailed", { defaultValue: "Payment failed" }));
      return;
    }
    onPaid();
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3" data-testid="autoparts-stripe-pay">
      <PaymentElement />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="w-full rounded-2xl bg-[hsl(152,45%,32%)] py-3 text-sm font-extrabold text-white disabled:opacity-60"
      >
        {busy
          ? t("common.loading", { defaultValue: "Loading…" })
          : t("autoparts.confirmPayment", { defaultValue: "Confirm payment" })}
      </button>
      {onCancel ? (
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="w-full rounded-2xl border border-[hsl(152,20%,88%)] py-2.5 text-sm font-bold text-[hsl(152,30%,30%)]"
        >
          {t("autoparts.payLater", { defaultValue: "Pay later" })}
        </button>
      ) : null}
    </form>
  );
}

/** Payment Element for autoparts PaymentIntent client secrets. */
export function AutopartsStripePay({
  clientSecret,
  publishableKey,
  onPaid,
  onCancel,
}: {
  clientSecret: string;
  publishableKey: string;
  onPaid: () => void;
  onCancel?: () => void;
}) {
  const stripePromise = useMemo(() => getStripePromise(publishableKey), [publishableKey]);
  const options = useMemo(() => ({ clientSecret }), [clientSecret]);

  return (
    <div className="rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4 shadow-sm">
      <Elements stripe={stripePromise} options={options}>
        <PayForm onPaid={onPaid} onCancel={onCancel} />
      </Elements>
    </div>
  );
}
