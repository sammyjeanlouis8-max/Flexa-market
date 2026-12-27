import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { apiFetch } from "@/lib/api";
import { fetchStripeConfig, getStripePromise } from "@/lib/stripeBrowser";

function money(amountCents: number, currency: string) {
  const value = (amountCents / 100).toFixed(2);
  return currency === "DOP" ? `${value} DOP` : `US$ ${value}`;
}

function CardForm({ amountLabel, preview }: { amountLabel: string; preview: boolean }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paid, setPaid] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (preview) {
      setError("Connectez-vous comme client pour payer ce devis.");
      return;
    }
    if (!stripe || !elements) return;
    setBusy(true);
    setError("");
    const result = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
      confirmParams: { return_url: window.location.href },
    });
    setBusy(false);
    if (result.error) {
      setError(result.error.message || "Le paiement a échoué.");
      return;
    }
    setPaid(true);
  }

  if (paid) {
    return (
      <div style={panel}>
        <div style={{ fontWeight: 800, fontSize: 18 }}>Paiement envoyé</div>
        <p style={{ color: "#5C6762" }}>La confirmation apparaîtra dans le chat dès que Stripe aura validé le paiement.</p>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} style={{ display: "grid", gap: 14 }}>
      <div style={panel}>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#0B3D32", marginBottom: 10 }}>Carte bancaire</div>
        <PaymentElement />
      </div>
      {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
      <button type="submit" disabled={busy || (!preview && !stripe)} style={payBtn}>
        {busy ? "Paiement…" : `Payer ${amountLabel}`}
      </button>
    </form>
  );
}

export default function DigitalDevisPay() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const preview = params.get("preview") === "1";
  const paymentRequestId = Number(params.get("id"));
  const mode = params.get("mode") === "partial" ? "partial" : "full";
  const queryAmount = Math.round(Number(params.get("amount") || "0") * 100);
  const returnedIntent = params.get("payment_intent");
  const queryCurrency = (params.get("currency") || "USD").toUpperCase() === "DOP" ? "DOP" : "USD";
  const [amountCents, setAmountCents] = useState(queryAmount);
  const [currency, setCurrency] = useState(queryCurrency);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [returnedPaid, setReturnedPaid] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError("");
    setClientSecret(null);
    setReturnedPaid(false);
    async function load() {
      try {
        const config = await fetchStripeConfig();
        if (cancelled) return;
        setPublishableKey(config.publishableKey);
        if (preview) return;
        if (!Number.isInteger(paymentRequestId) || paymentRequestId <= 0) {
          setError("Devis introuvable.");
          return;
        }
        if (returnedIntent) {
          const status = await apiFetch<{
            status: string;
            amountCents: number;
            amountPaidCents: number;
            currency: string;
            clientSecret: string | null;
            paymentIntentId: string | null;
            paymentIntentStatus: string | null;
            paymentIntentAmountCents: number | null;
          }>(`/api/chat/payment-requests/${paymentRequestId}/status`);
          if (cancelled) return;
          setAmountCents(Math.max(0, status.amountCents - status.amountPaidCents));
          setCurrency(String(status.currency || "USD").toUpperCase() === "DOP" ? "DOP" : "USD");
          const verifiedIntent = status.paymentIntentId === returnedIntent;
          // Stripe redirect parameters are browser input, not a payment
          // confirmation. Only use backend/Stripe-verified state.
          if (status.status === "paid" || (verifiedIntent && status.paymentIntentStatus === "succeeded")) {
            setClientSecret(null);
            setReturnedPaid(true);
            setError("");
            return;
          }
          if (verifiedIntent && status.clientSecret && status.paymentIntentAmountCents != null) {
            setAmountCents(status.paymentIntentAmountCents);
            setClientSecret(status.clientSecret);
            return;
          }
          setError("Le paiement est en cours de confirmation. Aucun nouveau paiement n'a été créé.");
          return;
        }
        const result = await apiFetch<{ clientSecret: string; amountCents: number; currency: string }>(
          `/api/chat/payment-requests/${paymentRequestId}/checkout`,
          {
            method: "POST",
            body: JSON.stringify({
              mode,
              amountCents: mode === "partial" ? queryAmount : undefined,
            }),
          },
        );
        if (cancelled) return;
        setClientSecret(result.clientSecret);
        setAmountCents(result.amountCents);
        setCurrency(String(result.currency || "USD").toUpperCase() === "DOP" ? "DOP" : "USD");
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [preview, paymentRequestId, mode, queryAmount, returnedIntent]);

  const stripePromise = useMemo(
    () => (publishableKey ? getStripePromise(publishableKey) : null),
    [publishableKey],
  );
  const amountLabel = money(amountCents > 0 ? amountCents : 0, currency);
  const elementsOptions = clientSecret
    ? { clientSecret }
    : { mode: "payment" as const, amount: Math.max(amountCents, 50), currency: currency.toLowerCase() };

  return (
    <div style={{ minHeight: "100dvh", background: "#F3F5F4", color: "#12201A" }}>
      <header style={{ background: "#0B3D32", color: "#fff", padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
        <button type="button" onClick={() => navigate("/messages")} style={{ border: 0, background: "transparent", color: "#fff", fontSize: 26, lineHeight: 1 }}>‹</button>
        <div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>Paiement du devis</div>
          <div style={{ fontSize: 13, opacity: 0.9 }}>Entrez votre carte pour payer</div>
        </div>
      </header>
      <main style={{ maxWidth: 440, margin: "0 auto", padding: 16, display: "grid", gap: 14 }}>
        <section style={panel}>
          <div style={{ fontSize: 13, color: "#5C6762" }}>Montant à payer</div>
          <div style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }}>{amountLabel}</div>
        </section>
        {returnedPaid ? (
          <div style={panel}>
            <div style={{ fontWeight: 800, fontSize: 18 }}>Paiement envoyé</div>
            <p style={{ color: "#5C6762" }}>La confirmation apparaîtra dans le chat dès que Stripe aura validé le paiement.</p>
          </div>
        ) : null}
        {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
        {stripePromise && (clientSecret || preview) && !returnedPaid ? (
          <Elements stripe={stripePromise} options={elementsOptions}>
            <CardForm amountLabel={amountLabel} preview={preview} />
          </Elements>
        ) : !error && !returnedPaid ? (
          <p style={{ color: "#5C6762" }}>Chargement du paiement sécurisé…</p>
        ) : null}
        <p style={{ fontSize: 12, color: "#5C6762", margin: 0 }}>Paiement traité par Stripe. Flexa ne conserve pas le numéro de carte.</p>
      </main>
    </div>
  );
}

const panel: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #E4E8E6",
  borderRadius: 16,
  padding: 16,
};

const payBtn: React.CSSProperties = {
  border: 0,
  borderRadius: 12,
  background: "#0B3D32",
  color: "#fff",
  fontWeight: 800,
  padding: "14px 12px",
};
