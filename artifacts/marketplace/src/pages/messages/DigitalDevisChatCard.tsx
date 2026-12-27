import { useState } from "react";
import { useTranslation } from "react-i18next";
import { digitalPaymentCanPay, type DigitalPaymentChatMessage } from "@/lib/digitalPaymentMessage";

const COPY = {
  fr: {
    devis: "Devis",
    receipt: "Reçu de paiement",
    remaining: "Reste à payer",
    paid: "Déjà payé",
    payFull: "Payer le montant total",
    payPart: "Payer une partie",
    partialLabel: "Montant à payer",
    continue: "Continuer vers le paiement",
    secure: "Paiement sécurisé",
    card: "Stripe ouvre la page de paiement. Saisissez le numéro de carte, la date d’expiration et le code de sécurité.",
    pending: "En attente",
    partial: "Paiement partiel",
    paidStatus: "Payé",
    expired: "Expiré",
    failed: "Échoué",
    stripeReceipt: "Voir le reçu Stripe",
  },
  ht: {
    devis: "Devis",
    receipt: "Resi peman",
    remaining: "Rès pou peye",
    paid: "Deja peye",
    payFull: "Peye tout montan an",
    payPart: "Peye yon pati",
    partialLabel: "Montan pou peye",
    continue: "Kontinye pou peye",
    secure: "Peman sekirize",
    card: "Stripe ap louvri paj peman an. Antre nimewo kat la, dat ekspirasyon an, ak kòd sekirite a.",
    pending: "An atant",
    partial: "Peman pasyèl",
    paidStatus: "Peye",
    expired: "Ekspire",
    failed: "Echwe",
    stripeReceipt: "Gade resi Stripe",
  },
  en: {
    devis: "Quote",
    receipt: "Payment receipt",
    remaining: "Remaining",
    paid: "Already paid",
    payFull: "Pay in full",
    payPart: "Pay a portion",
    partialLabel: "Amount to pay",
    continue: "Continue to payment",
    secure: "Secure payment",
    card: "Stripe opens the payment page. Enter the card number, expiration date, and security code.",
    pending: "Pending",
    partial: "Partially paid",
    paidStatus: "Paid",
    expired: "Expired",
    failed: "Failed",
    stripeReceipt: "View Stripe receipt",
  },
  es: {
    devis: "Cotización",
    receipt: "Recibo de pago",
    remaining: "Saldo pendiente",
    paid: "Ya pagado",
    payFull: "Pagar el total",
    payPart: "Pagar una parte",
    partialLabel: "Monto a pagar",
    continue: "Continuar al pago",
    secure: "Pago seguro",
    card: "Stripe abre la página de pago. Ingresa el número de tarjeta, la fecha de vencimiento y el código de seguridad.",
    pending: "Pendiente",
    partial: "Pago parcial",
    paidStatus: "Pagado",
    expired: "Vencido",
    failed: "Fallido",
    stripeReceipt: "Ver recibo de Stripe",
  },
} as const;

function displayMoney(label: string | null | undefined): string {
  const match = String(label || "").match(/([0-9]+(?:\.[0-9]+)?)\s*(USD|DOP)/i);
  if (!match) return String(label || "");
  const value = Number(match[1]).toFixed(2);
  return match[2].toUpperCase() === "USD" ? `US$ ${value}` : `${value} DOP`;
}

function statusLabel(status: string, copy: (typeof COPY)[keyof typeof COPY]): string {
  if (status === "Payé" || status === "Peye") return copy.paidStatus;
  if (status === "Partiel") return copy.partial;
  if (status === "Expiré") return copy.expired;
  if (status === "Échoué") return copy.failed;
  return copy.pending;
}

function statusTone(status: string): { bg: string; fg: string } {
  if (status === "Payé" || status === "Peye") return { bg: "#E5F6EE", fg: "#0B6B43" };
  if (status === "Partiel") return { bg: "#EEF4FF", fg: "#1D4E89" };
  if (status === "Expiré" || status === "Échoué") return { bg: "#FDECEC", fg: "#9B1C1C" };
  return { bg: "#FFF6E5", fg: "#8A5A00" };
}

export function DigitalDevisChatCard({
  payment,
  canPay,
  preview = false,
  lang: langProp,
}: {
  payment: DigitalPaymentChatMessage;
  canPay: boolean;
  preview?: boolean;
  lang?: string;
}) {
  const { i18n } = useTranslation();
  const lang = (langProp || i18n.language || "fr").split("-")[0];
  const copy = COPY[lang === "ht" || lang === "en" || lang === "es" ? lang : "fr"];
  const [partialOpen, setPartialOpen] = useState(false);
  const [partial, setPartial] = useState("");
  const [cardStep, setCardStep] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const payable = canPay && payment.kind === "request" && digitalPaymentCanPay(payment.status) && (preview || !!payment.paymentRequestId);
  const tone = statusTone(payment.status);

  async function start(mode: "full" | "partial") {
    const raw = mode === "partial" ? partial : "";
    const amount = mode === "partial" ? raw : "";
    const currency = (payment.amountLabel.match(/USD|DOP/i)?.[0] || "USD").toUpperCase();
    const params = new URLSearchParams({
      mode,
      currency,
    });
    if (preview) params.set("preview", "1");
    if (payment.paymentRequestId) params.set("id", String(payment.paymentRequestId));
    if (mode === "partial") params.set("amount", amount);
    else {
      const remaining = payment.remainingLabel || payment.amountLabel;
      const match = remaining.match(/([0-9]+(?:\.[0-9]+)?)/);
      if (match) params.set("amount", match[1]);
    }
    window.location.assign(`/services/digital/devis-pay?${params.toString()}`);
  }

  if (payment.kind === "receipt") {
    return (
      <div style={cardStyle} data-testid="digital-payment-receipt">
        <div style={topRow}>
          <span style={kicker}>{copy.receipt}</span>
          <span style={{ ...badge, background: "#E5F6EE", color: "#0B6B43" }}>{copy.paidStatus}</span>
        </div>
        <div style={titleStyle}>{payment.orderLabel}</div>
        <div style={amountStyle}>{displayMoney(payment.amountLabel)}</div>
        {payment.receiptUrl ? (
          <a href={payment.receiptUrl} target="_blank" rel="noreferrer" style={linkStyle}>{copy.stripeReceipt}</a>
        ) : null}
      </div>
    );
  }

  return (
    <div style={cardStyle} data-testid="digital-payment-request">
      <div style={topRow}>
        <span style={kicker}>{copy.devis}</span>
        <span style={{ ...badge, background: tone.bg, color: tone.fg }}>{statusLabel(payment.status, copy)}</span>
      </div>
      <div style={titleStyle}>{payment.description || payment.orderLabel}</div>
      {payment.orderLabel && payment.description ? <div style={metaStyle}>{payment.orderLabel}</div> : null}
      <div style={amountStyle}>{displayMoney(payment.amountLabel)}</div>
      <div style={summaryStyle}>
        {payment.paidLabel ? <div style={summaryRow}><span>{copy.paid}</span><strong>{displayMoney(payment.paidLabel)}</strong></div> : null}
        {payment.remainingLabel ? <div style={summaryRow}><span>{copy.remaining}</span><strong>{displayMoney(payment.remainingLabel)}</strong></div> : null}
      </div>
      {error ? <div role="alert" style={{ color: "#b91c1c", marginTop: 8, fontSize: 13 }}>{error}</div> : null}
      {canPay && payment.kind === "request" && digitalPaymentCanPay(payment.status) && !preview && !payment.paymentRequestId ? (
        <div style={metaStyle}>Demandez un nouveau devis pour payer en toute sécurité.</div>
      ) : null}
      {payable && !cardStep ? (
        <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
          <button type="button" disabled={busy} onClick={() => void start("full")} data-testid="digital-payment-pay-full" style={primaryBtn}>
            {copy.payFull}
          </button>
          <button type="button" disabled={busy} onClick={() => setPartialOpen(true)} data-testid="digital-payment-pay-partial" style={secondaryBtn}>
            {copy.payPart}
          </button>
          {partialOpen ? (
            <div style={{ display: "grid", gap: 8 }}>
              <label style={{ fontSize: 13, fontWeight: 700, color: "#24312C" }}>
                {copy.partialLabel}
                <input
                  inputMode="decimal"
                  value={partial}
                  onChange={(e) => setPartial(e.target.value.replace(/[^0-9.]/g, ""))}
                  data-testid="digital-payment-partial-amount"
                  style={inputStyle}
                />
              </label>
              <button type="button" disabled={busy || !partial} onClick={() => void start("partial")} style={primaryBtn}>
                {copy.continue}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {cardStep ? (
        <div style={secureBox} data-testid="digital-payment-card-step">
          <div style={{ fontWeight: 800, color: "#0B3D32" }}>{copy.secure}</div>
          {payAmount ? <div style={{ marginTop: 4, fontWeight: 800 }}>{copy.partialLabel} · {payAmount}</div> : null}
          <div style={{ fontSize: 13, marginTop: 4, color: "#3D4A45", lineHeight: 1.45 }}>{copy.card}</div>
        </div>
      ) : null}
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  width: "min(320px, 86vw)",
  borderRadius: 18,
  border: "1px solid #E3E8E5",
  background: "#fff",
  padding: "14px 14px 16px",
  color: "#12201A",
  boxShadow: "0 8px 24px rgba(16, 32, 26, 0.06)",
};

const topRow: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 };
const kicker: React.CSSProperties = { fontSize: 11, fontWeight: 800, letterSpacing: 0.6, color: "#0B3D32", textTransform: "uppercase" };
const badge: React.CSSProperties = { borderRadius: 999, padding: "4px 8px", fontSize: 11, fontWeight: 800 };
const titleStyle: React.CSSProperties = { fontWeight: 800, fontSize: 16, marginTop: 10, lineHeight: 1.3 };
const metaStyle: React.CSSProperties = { color: "#5C6762", fontSize: 13, marginTop: 2 };
const amountStyle: React.CSSProperties = { fontSize: 26, fontWeight: 900, marginTop: 10, letterSpacing: -0.4 };
const summaryStyle: React.CSSProperties = { display: "grid", gap: 6, marginTop: 10, fontSize: 13, color: "#3D4A45" };
const summaryRow: React.CSSProperties = { display: "flex", justifyContent: "space-between", gap: 12 };
const primaryBtn: React.CSSProperties = { border: 0, borderRadius: 12, background: "#0B3D32", color: "#fff", fontWeight: 800, padding: "12px 12px", cursor: "pointer" };
const secondaryBtn: React.CSSProperties = { border: "1.5px solid #0B3D32", borderRadius: 12, background: "#fff", color: "#0B3D32", fontWeight: 800, padding: "12px 12px", cursor: "pointer" };
const inputStyle: React.CSSProperties = { display: "block", width: "100%", marginTop: 6, border: "1px solid #E1E6E3", borderRadius: 12, padding: "11px 12px", font: "inherit" };
const secureBox: React.CSSProperties = { marginTop: 12, background: "#F4F8F6", borderRadius: 14, padding: "12px 12px", border: "1px solid #E3E8E5" };
const linkStyle: React.CSSProperties = { display: "inline-block", marginTop: 10, color: "#0B3D32", fontWeight: 800, textDecoration: "none" };
