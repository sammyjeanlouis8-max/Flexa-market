import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDigitalPaymentMessage } from "./digitalPaymentMessage.ts";

describe("parseDigitalPaymentMessage", () => {
  it("reads a pending devis and its Stripe Checkout link", () => {
    const parsed = parseDigitalPaymentMessage("digital_payment_request", [
      "Demande de paiement",
      "Commande FS-44",
      "Développement web",
      "Montant : 25.00 USD",
      "Statut : En attente",
      "Payer : https://checkout.stripe.com/c/pay/cs_test_1",
    ].join("\n"));
    assert.equal(parsed?.kind, "request");
    assert.equal(parsed?.amountLabel, "25.00 USD");
    assert.equal(parsed?.status, "En attente");
    assert.match(String(parsed?.checkoutUrl), /checkout\.stripe\.com/);
    const withId = parseDigitalPaymentMessage("digital_payment_request", [
      "Demande de paiement",
      "Devis : 12",
      "Commande FS-44",
      "Développement web",
      "Montant : 25.00 USD",
      "Reste : 15.00 USD",
      "Statut : Partiel",
    ].join("\n"));
    assert.equal(withId?.paymentRequestId, 12);
    assert.equal(withId?.status, "Partiel");
    assert.equal(withId?.remainingLabel, "15.00 USD");
  });

  it("reads a paid receipt", () => {
    const parsed = parseDigitalPaymentMessage("digital_payment_receipt", [
      "Reçu de paiement",
      "Commande FS-44",
      "Montant payé : 25.00 USD",
      "Date : 2026-12-26T12:00:00.000Z",
      "Statut : Payé",
      "Reçu Stripe : https://pay.stripe.com/receipts/test",
    ].join("\n"));
    assert.equal(parsed?.kind, "receipt");
    assert.equal(parsed?.status, "Payé");
    assert.match(String(parsed?.receiptUrl), /pay\.stripe\.com/);
  });
});
