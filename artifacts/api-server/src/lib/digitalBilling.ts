/** Snapshot at order creation. Checkout remains deferred, no funds are moved. */
export function digitalAmounts(amountCents: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > 2147483647) {
    throw new RangeError("Invalid digital order amount");
  }
  const commissionCents = Math.floor((amountCents * 15 + 50) / 100);
  return { commissionCents, sellerNetCents: amountCents - commissionCents };
}

export function digitalInvoiceText(id: number, cents: number, currency: string, expiry: Date) {
  return [
    `Flexa · Facture pro forma Nº FS-${id}`,
    `Commande numérique Nº ${id}`,
    `Total : ${(cents / 100).toFixed(2)} ${currency}`,
    `Expiration : ${expiry.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "Aucun débit effectué. Consultez le statut dans Mes commandes.",
  ].join("\n");
}
