/** New digital orders only; existing orders settle using their frozen amounts. */
export const DIGITAL_SELLER_COMMISSION_PERCENT = 10;

/** Snapshot at order creation. Checkout remains deferred, no funds are moved. */
export function digitalAmounts(amountCents: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > 2147483647) {
    throw new RangeError("Invalid digital order amount");
  }
  const commissionCents = Math.floor((amountCents * DIGITAL_SELLER_COMMISSION_PERCENT + 50) / 100);
  return { commissionCents, sellerNetCents: amountCents - commissionCents };
}

export type DigitalInvoiceLang = "en" | "fr" | "ht" | "es";

export function digitalInvoiceLang(raw: string | null | undefined): DigitalInvoiceLang {
  const code = String(raw || "en").toLowerCase().slice(0, 2);
  if (code === "fr" || code === "ht" || code === "es") return code;
  return "en";
}

const INVOICE_COPY: Record<DigitalInvoiceLang, {
  title: string;
  order: string;
  total: string;
  expires: string;
  unpaid: string;
}> = {
  en: {
    title: "Flexa · Pro forma invoice No. FS-",
    order: "Digital order No. ",
    total: "Total: ",
    expires: "Expires: ",
    unpaid: "No charge was made. Check the status in My orders.",
  },
  fr: {
    title: "Flexa · Facture pro forma Nº FS-",
    order: "Commande numérique Nº ",
    total: "Total : ",
    expires: "Expiration : ",
    unpaid: "Aucun débit effectué. Consultez le statut dans Mes commandes.",
  },
  ht: {
    title: "Flexa · Fakti pro fòma No FS-",
    order: "Kòmand dijital No ",
    total: "Total: ",
    expires: "Ekspire: ",
    unpaid: "Pa gen okenn peman ki fèt. Gade estati a nan Kòmand mwen yo.",
  },
  es: {
    title: "Flexa · Factura pro forma N.º FS-",
    order: "Pedido digital N.º ",
    total: "Total: ",
    expires: "Vence: ",
    unpaid: "No se realizó ningún cargo. Consulta el estado en Mis pedidos.",
  },
};

export function digitalInvoiceText(
  id: number,
  cents: number,
  currency: string,
  expiry: Date,
  language?: string | null,
) {
  const copy = INVOICE_COPY[digitalInvoiceLang(language)];
  return [
    `${copy.title}${id}`,
    `${copy.order}${id}`,
    `${copy.total}${(cents / 100).toFixed(2)} ${currency}`,
    `${copy.expires}${expiry.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    copy.unpaid,
  ].join("\n");
}

/**
 * A keyed retry must replay only that key.
 * A new key is a new order, even when the package and notes match.
 * Without a key, only a double submit in the last few seconds is reused.
 * An accepted offer still maps to one order.
 */
export const DIGITAL_KEYLESS_RETRY_SECONDS = 10;

export function digitalOrderReplayMode(key: string | null, offerId: number | null) {
  return {
    matchRequestKey: key != null,
    matchOffer: offerId != null,
    matchRecentKeylessPackage: key == null,
  };
}
