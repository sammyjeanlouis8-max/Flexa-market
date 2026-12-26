import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { digitalPaymentCanPay, type DigitalPaymentChatMessage } from "@/lib/digitalPaymentMessage";

export function DigitalDevisChatCard({
  payment,
  canPay,
  preview = false,
}: {
  payment: DigitalPaymentChatMessage;
  canPay: boolean;
  preview?: boolean;
}) {
  const [partialOpen, setPartialOpen] = useState(false);
  const [partial, setPartial] = useState("");
  const [cardStep, setCardStep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const payable = canPay && payment.kind === "request" && digitalPaymentCanPay(payment.status);

  async function start(mode: "full" | "partial") {
    if (preview) {
      setCardStep(true);
      return;
    }
    if (!payment.paymentRequestId) {
      if (payment.checkoutUrl) window.location.assign(payment.checkoutUrl);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const amountCents = mode === "partial" ? Math.round(Number(partial) * 100) : undefined;
      const result = await apiFetch<{ checkoutUrl: string }>(`/api/chat/payment-requests/${payment.paymentRequestId}/checkout`, {
        method: "POST",
        body: JSON.stringify({ mode, amountCents }),
      });
      window.location.assign(result.checkoutUrl);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (payment.kind === "receipt") {
    return (
      <div style={cardStyle} data-testid="digital-payment-receipt">
        <div style={kicker}>Reçu de paiement</div>
        <div style={{ fontWeight: 800 }}>{payment.orderLabel}</div>
        <div style={{ fontSize: 20, fontWeight: 900, marginTop: 6 }}>{payment.amountLabel}</div>
        <div>Statut : {payment.status}</div>
        {payment.receiptUrl ? <a href={payment.receiptUrl} target="_blank" rel="noreferrer">Reçu Stripe</a> : null}
      </div>
    );
  }

  return (
    <div style={cardStyle} data-testid="digital-payment-request">
      <div style={kicker}>Devis</div>
      <div style={{ fontWeight: 800, fontSize: 16 }}>{payment.description || payment.orderLabel}</div>
      <div style={{ color: "#5C6762", fontSize: 13 }}>{payment.orderLabel}</div>
      <div style={{ fontSize: 22, fontWeight: 900, marginTop: 8 }}>{payment.amountLabel}</div>
      {payment.paidLabel ? <div>Déjà payé : {payment.paidLabel}</div> : null}
      {payment.remainingLabel ? <div>Reste à payer : {payment.remainingLabel}</div> : null}
      <div style={{ marginTop: 4 }}>Statut : {payment.status}</div>
      {error ? <div role="alert" style={{ color: "#b91c1c", marginTop: 6 }}>{error}</div> : null}
      {payable && !cardStep ? (
        <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
          <button type="button" disabled={busy} onClick={() => void start("full")} data-testid="digital-payment-pay-full" style={primaryBtn}>
            Peye tout
          </button>
          <button type="button" disabled={busy} onClick={() => setPartialOpen(true)} data-testid="digital-payment-pay-partial" style={secondaryBtn}>
            Peye yon pati
          </button>
          {partialOpen ? (
            <div style={{ display: "grid", gap: 6 }}>
              <label style={{ fontSize: 13, fontWeight: 700 }}>
                Montant ou vle peye
                <input
                  inputMode="decimal"
                  value={partial}
                  onChange={(e) => setPartial(e.target.value.replace(/[^0-9.]/g, ""))}
                  data-testid="digital-payment-partial-amount"
                  style={{ display: "block", width: "100%", marginTop: 4, border: "1px solid #E1E6E3", borderRadius: 10, padding: 10 }}
                />
              </label>
              <button type="button" disabled={busy || !partial} onClick={() => void start("partial")} style={primaryBtn}>
                Kontinye
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {cardStep ? (
        <div style={{ marginTop: 10, background: "#F4F7F5", borderRadius: 12, padding: 10 }} data-testid="digital-payment-card-step">
          <div style={{ fontWeight: 800 }}>Antre kat ou</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>Stripe ap louvri paj peman an. Ou antre nimewo kat la, dat la, ak kòd sekirite a pou peye.</div>
        </div>
      ) : null}
      {payment.receiptUrl ? <a href={payment.receiptUrl}>Reçu Stripe</a> : null}
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  maxWidth: "86%",
  borderRadius: 16,
  border: "1px solid #DFE4E8",
  background: "#fff",
  padding: "12px 14px",
  color: "#101020",
};

const kicker: React.CSSProperties = { fontSize: 12, fontWeight: 800, color: "#00583B" };
const primaryBtn: React.CSSProperties = { border: 0, borderRadius: 12, background: "#00583B", color: "#fff", fontWeight: 800, padding: "10px 12px" };
const secondaryBtn: React.CSSProperties = { border: "1.5px solid #00583B", borderRadius: 12, background: "#fff", color: "#00583B", fontWeight: 800, padding: "10px 12px" };
