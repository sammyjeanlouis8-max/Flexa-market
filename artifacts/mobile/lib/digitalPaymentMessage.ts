export type DigitalPaymentChatMessage = {
  kind: "request" | "receipt";
  orderLabel: string;
  description: string;
  amountLabel: string;
  status: string;
  checkoutUrl: string | null;
  receiptUrl: string | null;
  paidAt: string | null;
  paymentRequestId: number | null;
  remainingLabel: string | null;
  paidLabel: string | null;
};

function lineValue(content: string, prefix: string): string | null {
  const line = content.split("\n").find((row) => row.startsWith(prefix));
  return line ? line.slice(prefix.length).trim() : null;
}

const META_PREFIXES = ["Demande", "Commande", "Montant", "Statut", "Payer", "Devis", "Déjà", "Reste", "Reçu"];

export function parseDigitalPaymentMessage(
  messageType: string | null | undefined,
  content: string | null | undefined,
): DigitalPaymentChatMessage | null {
  const type = String(messageType || "");
  const text = String(content || "");
  if (type === "digital_payment_request" || text.startsWith("Demande de paiement\n")) {
    const checkout = lineValue(text, "Payer : ");
    const requestId = Number(lineValue(text, "Devis : ") || "");
    const description = text.split("\n").find((line) => line && !META_PREFIXES.some((prefix) => line.startsWith(prefix))) || "";
    return {
      kind: "request",
      orderLabel: lineValue(text, "Commande ") || "",
      description,
      amountLabel: lineValue(text, "Montant : ") || "",
      status: lineValue(text, "Statut : ") || "",
      checkoutUrl: checkout && /^https:\/\/checkout\.stripe\.com\//.test(checkout) ? checkout : null,
      receiptUrl: null,
      paidAt: null,
      paymentRequestId: Number.isInteger(requestId) && requestId > 0 ? requestId : null,
      remainingLabel: lineValue(text, "Reste : "),
      paidLabel: lineValue(text, "Déjà payé : "),
    };
  }
  if (type === "digital_payment_receipt" || text.startsWith("Reçu de paiement\n")) {
    const receipt = lineValue(text, "Reçu Stripe : ");
    return {
      kind: "receipt",
      orderLabel: lineValue(text, "Commande ") || "",
      description: "",
      amountLabel: lineValue(text, "Montant payé : ") || "",
      status: lineValue(text, "Statut : ") || "Payé",
      checkoutUrl: null,
      receiptUrl: receipt && /^https:\/\//.test(receipt) ? receipt : null,
      paidAt: lineValue(text, "Date : "),
      paymentRequestId: null,
      remainingLabel: null,
      paidLabel: null,
    };
  }
  return null;
}

export function digitalPaymentCanPay(status: string): boolean {
  return status === "En attente" || status === "Partiel";
}
