import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Elements, ExpressCheckoutElement, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { apiFetch } from "@/lib/api";
import { fetchStripeConfig, getStripePromise } from "@/lib/stripeBrowser";

type PaymentMethod = "stripe" | "fm_card";
type Quote = {
  status: string;
  amountCents: number;
  amountPaidCents: number;
  currency: string;
  allowedMethods: PaymentMethod[];
  paymentIntentId: string | null;
  paymentIntentStatus: string | null;
  paymentPendingConfirmation?: boolean;
  paymentIntentAmountCents: number | null;
  clientSecret: string | null;
};

function money(amountCents: number, currency: string) {
  const value = (amountCents / 100).toFixed(2);
  return currency === "USD" ? `US$ ${value}` : `${value} ${currency}`;
}

function CardForm({ amountLabel, preview, onSubmitted, onBusyChange }: { amountLabel: string; preview: boolean; onSubmitted: () => void; onBusyChange: (busy: boolean) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const [walletsAvailable, setWalletsAvailable] = useState(false);

  async function confirm() {
    if (preview || !stripe || !elements || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      const validation = await elements.submit();
      if (validation.error) { setError(validation.error.message || "Vérifiez vos informations de paiement."); return; }
      const returnUrl = new URL(window.location.href);
      for (const key of ["payment_intent", "payment_intent_client_secret", "redirect_status"]) returnUrl.searchParams.delete(key);
      const result = await stripe.confirmPayment({
        elements, redirect: "if_required",
        confirmParams: { return_url: returnUrl.toString() },
      });
      if (result.error) { setError(result.error.message || "Le paiement a échoué."); return; }
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le paiement a échoué.");
    } finally {
      submitting.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <form onSubmit={e => { e.preventDefault(); void confirm(); }} style={{ display: "grid", gap: 14 }}>
      {!preview ? <div hidden={!walletsAvailable} style={panel} data-testid="digital-devis-wallets">
        <ExpressCheckoutElement
          options={{ paymentMethods: { applePay: "auto", googlePay: "auto", link: "never" }, buttonHeight: 48 }}
          onReady={({ availablePaymentMethods }) => setWalletsAvailable(Boolean(availablePaymentMethods?.applePay || availablePaymentMethods?.googlePay))}
          onConfirm={() => void confirm()}
        />
      </div> : null}
      <div style={panel}>
        <div style={{ fontSize: 13, fontWeight: 800, color: "#0B3D32", marginBottom: 10 }}>Carte bancaire</div>
        <PaymentElement options={{ wallets: { applePay: "auto", googlePay: "auto" } }} />
      </div>
      {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
      <button type="submit" disabled={busy || preview || !stripe || !elements} style={payBtn}>{busy ? "Paiement…" : `Payer ${amountLabel}`}</button>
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
  const [quote, setQuote] = useState<Quote | null>(null);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [publishableKey, setPublishableKey] = useState<string | null>(null);
  const [chargeAmount, setChargeAmount] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [stripeBusy, setStripeBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [revision, setRevision] = useState(0);
  const walletKey = useRef("");
  const inFlight = useRef(false);
  const getStatus = () => apiFetch<Quote>(`/api/chat/payment-requests/${paymentRequestId}/status`);

  useEffect(() => {
    let canceled = false;
    setQuote(null); setMethod(null); setClientSecret(null); setChargeAmount(null);
    setError(""); setNotice(""); setSubmitted(false); setLoading(true);
    walletKey.current = "";
    async function load() {
      try {
        if (preview) {
          const config = await fetchStripeConfig();
          if (!canceled) setPublishableKey(config.publishableKey);
          return;
        }
        if (!Number.isSafeInteger(paymentRequestId) || paymentRequestId <= 0) throw new Error("Devis introuvable.");
        // The amount, parties, balance and payment methods come from the API.
        const data = await getStatus();
        if (canceled) return;
        setQuote(data);
        if (returnedIntent) {
          // URL parameters are not evidence of a payment. Do not create another
          // intent after 3DS until the backend confirms the previous payment.
          if (data.status === "paid") setNotice("Paiement confirmé.");
          else if (data.paymentIntentId === returnedIntent && data.status === "partial" && data.paymentIntentStatus === "succeeded" && !data.paymentPendingConfirmation) { setSubmitted(true); setNotice("Paiement partiel confirmé."); }
          else if (data.paymentIntentId === returnedIntent && data.clientSecret && data.paymentIntentAmountCents != null) {
            const config = await fetchStripeConfig();
            if (canceled) return;
            setPublishableKey(config.publishableKey);
            setMethod("stripe"); setClientSecret(data.clientSecret); setChargeAmount(data.paymentIntentAmountCents);
          } else {
            setSubmitted(true);
            setNotice("Paiement en cours de confirmation. Actualisez le statut avant un nouveau paiement.");
          }
        }
      } catch (err) {
        if (!canceled) setError(err instanceof Error ? err.message : "Impossible de charger le devis.");
      } finally {
        if (!canceled) setLoading(false);
      }
    }
    void load();
    return () => { canceled = true; };
  }, [preview, paymentRequestId, mode, queryAmount, returnedIntent, revision]);

  const remaining = quote ? Math.max(0, quote.amountCents - quote.amountPaidCents) : null;
  const requested = preview ? queryAmount : remaining === null ? null : mode === "partial" ? queryAmount : remaining;
  const validAmount = requested !== null && Number.isSafeInteger(requested) && requested >= 50 &&
    (preview || remaining !== null && requested <= remaining && (remaining === requested || remaining - requested >= 50));
  const payable = !!quote && ["pending", "partial"].includes(quote.status) && validAmount && !submitted && !quote.paymentPendingConfirmation;
  const methods = quote?.allowedMethods ?? [];
  const currency = quote?.currency || queryCurrency;
  const amountForDisplay = chargeAmount ?? requested;
  const amountLabel = amountForDisplay !== null && amountForDisplay >= 0 ? money(amountForDisplay, currency) : "—";
  const stripePromise = useMemo(() => publishableKey ? getStripePromise(publishableKey) : null, [publishableKey]);

  async function chooseStripe() {
    if (!payable || !methods.includes("stripe") || inFlight.current || stripeBusy || method === "stripe") return;
    inFlight.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiFetch<{clientSecret: string; amountCents: number; currency: string; publishableKey?: string}>(
        `/api/chat/payment-requests/${paymentRequestId}/checkout`, { method: "POST", body: JSON.stringify({method: "stripe", mode, amountCents: mode === "partial" ? requested : undefined}) });
      if (!result.clientSecret) throw new Error("Paiement Stripe indisponible.");
      const key = result.publishableKey || (await fetchStripeConfig()).publishableKey;
      setPublishableKey(key); setClientSecret(result.clientSecret); setChargeAmount(result.amountCents); setMethod("stripe");
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); inFlight.current = false; }
  }

  async function payFmCard() {
    if (!payable || !methods.includes("fm_card") || method !== "fm_card" || inFlight.current || stripeBusy) return;
    inFlight.current = true; setBusy(true); setError(""); setNotice("");
    // Keep the same key on network failure; each confirmed action spends once.
    if (!walletKey.current) walletKey.current = crypto.randomUUID();
    try {
      const result = await apiFetch<{status: string; remainingCents: number; amountCents: number}>(
        `/api/chat/payment-requests/${paymentRequestId}/checkout`, {method: "POST",
          body: JSON.stringify({method: "fm_card", mode, amountCents: mode === "partial" ? requested : undefined, confirm: true, idempotencyKey: walletKey.current})});
      setQuote(previous => previous ? {...previous, status: result.status, amountPaidCents: previous.amountCents - result.remainingCents} : previous);
      setChargeAmount(null); setClientSecret(null); setSubmitted(true);
      setNotice(result.status === "paid" ? "Paiement FM Card confirmé." : "Paiement partiel FM Card confirmé.");
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); inFlight.current = false; }
  }

  function onCardSubmitted() {
    setSubmitted(true); setClientSecret(null); setNotice("Paiement envoyé. Confirmation en cours.");
    void getStatus().then(data => {
      setQuote(data);
      if (data.status === "paid") setNotice("Paiement confirmé.");
    }).catch(() => {});
  }

  return (
    <div style={{ minHeight: "100dvh", background: "#F3F5F4", color: "#12201A" }}>
      <header style={{ background: "#0B3D32", color: "#fff", padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
        <button type="button" onClick={() => navigate("/messages")} aria-label="Retour" style={{ border: 0, background: "transparent", color: "#fff", fontSize: 26, lineHeight: 1 }}>‹</button>
        <div><div style={{ fontSize: 18, fontWeight: 800 }}>Paiement du devis</div><div style={{ fontSize: 13, opacity: 0.9 }}>Paiement sécurisé</div></div>
      </header>
      <main style={{ maxWidth: 440, margin: "0 auto", padding: 16, display: "grid", gap: 14 }}>
        <section style={panel}>
          <div style={{ fontSize: 13, color: "#5C6762" }}>Montant à payer</div>
          <div data-testid="digital-devis-amount" style={{ fontSize: 28, fontWeight: 900, marginTop: 4 }}>{loading ? "…" : amountLabel}</div>
          {quote ? <p style={{color:"#5C6762", marginBottom:0}}>Total : {money(quote.amountCents, quote.currency)} · Déjà payé : {money(quote.amountPaidCents, quote.currency)}</p> : null}
        </section>
        {error ? <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p> : null}
        {notice ? <p role="status" style={panel}>{notice}</p> : null}
        {quote && !validAmount && !submitted && quote.status !== "paid" ? <p role="alert" style={{color:"#b91c1c"}}>Montant non valide ou solde insuffisant. Retournez au devis pour choisir le montant.</p> : null}
        {quote?.paymentPendingConfirmation && !notice ? <p role="status" style={panel}>Paiement en cours de confirmation. Actualisez le statut.</p> : null}
        {quote?.status === "paid" && !notice ? <p style={panel}>Devis payé.</p> : null}
        {payable ? <section style={{...panel, display:"grid", gap:10}}>
          <strong>Choisir le moyen de paiement</strong>
          {methods.includes("stripe") ? <button type="button" data-testid="digital-pay-stripe" disabled={busy || stripeBusy || method === "stripe"} onClick={() => void chooseStripe()} style={method === "stripe" ? payBtn : optionBtn}>Stripe (carte et portefeuilles)</button> : null}
          {methods.includes("fm_card") ? <button type="button" data-testid="digital-pay-fm-card" disabled={busy || stripeBusy} onClick={() => { setMethod("fm_card"); setClientSecret(null); setChargeAmount(null); setError(""); }} style={method === "fm_card" ? payBtn : optionBtn}>FM Card</button> : null}
        </section> : null}
        {method === "fm_card" && payable ? <section style={{...panel, display:"grid", gap:10}}>
          <div>Le montant sera débité de votre solde FM Card et conservé jusqu’à la validation du service.</div>
          <button type="button" data-testid="digital-pay-fm-confirm" disabled={busy} onClick={() => void payFmCard()} style={payBtn}>{busy ? "Paiement…" : `Confirmer ${amountLabel}`}</button>
        </section> : null}
        {stripePromise && (clientSecret && method === "stripe" && !submitted || preview && validAmount) ? (
          <Elements key={clientSecret || "preview"} stripe={stripePromise} options={clientSecret ? {clientSecret} : {mode:"payment", amount:Math.max(queryAmount,50), currency:currency.toLowerCase()}}>
            <CardForm amountLabel={amountLabel} preview={preview} onSubmitted={onCardSubmitted} onBusyChange={setStripeBusy} />
          </Elements>
        ) : null}
        {loading || busy ? <p role="status" style={{color:"#5C6762"}}>Chargement du paiement sécurisé…</p> : null}
        {!preview && !loading && !busy && !stripeBusy ? <button type="button" onClick={() => {
          // Clear Stripe redirect parameters to allow a new partial payment only
          // after the user explicitly refreshes the authoritative status.
          if (returnedIntent) {
            const clean = new URLSearchParams(search);
            clean.delete("payment_intent"); clean.delete("payment_intent_client_secret"); clean.delete("redirect_status");
            navigate(`/services/digital/devis-pay?${clean.toString()}`, {replace:true});
          } else setRevision(v => v + 1);
        }} style={optionBtn}>Actualiser le statut</button> : null}
        <p style={{fontSize:12,color:"#5C6762",margin:0}}>Flexa ne conserve pas le numéro de carte.</p>
      </main>
    </div>
  );
}

const panel: React.CSSProperties = { background:"#fff", border:"1px solid #E4E8E6", borderRadius:16, padding:16 };
const payBtn: React.CSSProperties = { border:0, borderRadius:12, background:"#0B3D32", color:"#fff", fontWeight:800, padding:"14px 12px", cursor:"pointer" };
const optionBtn: React.CSSProperties = { ...payBtn, background:"#fff", color:"#0B3D32", border:"1.5px solid #0B3D32" };
