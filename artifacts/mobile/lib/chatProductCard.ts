/**
 * Normalize module product/service cards for native chat bubbles.
 * Keeps parsers in lib/*ChatCard.ts as the source of truth — no second engines.
 */
import { resolveMediaUrl } from "@/lib/mediaUrl";
import {
  parseAutopartsCard,
  type AutopartsProductCardPayload,
} from "@/lib/autopartsChatCard";
import {
  parseBeautyCard,
  type BeautyServiceCardPayload,
} from "@/lib/beautyChatCard";
import {
  parseServicesCard,
  type ServicesOfferingCardPayload,
} from "@/lib/servicesChatCard";
import {
  parseWholesaleCard,
  parseWholesalePaymentCard,
  parseWholesaleQuoteCard,
  type WholesaleProductCardPayload,
  type WholesalePaymentCardPayload,
  type WholesaleQuoteCardPayload,
} from "@/lib/wholesaleChatCard";

export type ChatProductPreview = {
  module: "wholesale" | "wholesale_quote" | "wholesale_payment" | "autoparts" | "services" | "beauty";
  id: number;
  eyebrow: string;
  title: string;
  imageUri: string | null;
  priceLabel: string | null;
  metaLabel: string | null;
  /** Expo-router path for product/service details. */
  href: string;
};

function money(amount: number, currency: string): string {
  const cur = currency || "USD";
  const n = Number(amount) || 0;
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: cur,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${cur} ${n.toFixed(2)}`;
  }
}

function fromWholesale(card: WholesaleProductCardPayload): ChatProductPreview {
  const price =
    card.unitPrice > 0
      ? `${money(card.unitPrice, card.currency)}${
          card.wholesaleUnitType ? ` / ${card.wholesaleUnitType}` : ""
        }`
      : null;
  const meta = [
    card.minOrderQty ? `MOQ ${card.minOrderQty}` : null,
    card.qty ? `Qty ${card.qty}` : null,
    [card.warehouseCity, card.warehouseCountry].filter(Boolean).join(", ") || null,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    module: "wholesale",
    id: card.productId,
    eyebrow: "Flexa Wholesale",
    title: card.title,
    imageUri: resolveMediaUrl(card.image) ?? null,
    priceLabel: price,
    metaLabel: meta || null,
    href: `/wholesale/products/${card.productId}`,
  };
}

function fromWholesaleQuote(card: WholesaleQuoteCardPayload): ChatProductPreview {
  const first = card.items[0];
  return {
    module: "wholesale_quote",
    id: card.quotationId,
    eyebrow: "Wholesale quotation",
    title: card.publicRef,
    imageUri: resolveMediaUrl(first?.imageUrl) ?? null,
    priceLabel: money(card.total, card.currency),
    metaLabel: [card.status, card.supplierName, `v${card.version}`].filter(Boolean).join(" · ") || null,
    href: `/wholesale/quotes/${card.quotationId}`,
  };
}

function fromWholesalePayment(card: WholesalePaymentCardPayload): ChatProductPreview {
  return {
    module: "wholesale_payment",
    id: card.paymentRequestId,
    eyebrow: "Payment request",
    title: card.publicRef,
    imageUri: null,
    priceLabel: money(card.amount, card.currency),
    metaLabel: [card.status, card.quotationRef, card.orderRef].filter(Boolean).join(" · ") || null,
    href: `/wholesale/payments/${card.paymentRequestId}`,
  };
}

function fromAutoparts(card: AutopartsProductCardPayload): ChatProductPreview {
  return {
    module: "autoparts",
    id: card.listingId,
    eyebrow: "Flexa Auto Parts",
    title: card.title,
    imageUri: resolveMediaUrl(card.image) ?? null,
    priceLabel: card.price > 0 ? money(card.price, card.currency) : null,
    metaLabel: [card.brand, card.oem, card.condition].filter(Boolean).join(" · ") || null,
    href: `/autoparts/product/${card.listingId}`,
  };
}

function fromServices(card: ServicesOfferingCardPayload): ChatProductPreview {
  return {
    module: "services",
    id: card.offeringId || card.businessId,
    eyebrow: "Flexa Services",
    title: card.title,
    imageUri: resolveMediaUrl(card.image) ?? null,
    priceLabel:
      card.price != null && card.currency
        ? money(card.price, card.currency)
        : null,
    metaLabel: [card.businessName, card.serviceLocation].filter(Boolean).join(" · ") || null,
    href: `/services/${card.businessId}`,
  };
}

function fromBeauty(card: BeautyServiceCardPayload): ChatProductPreview {
  const major = (card.priceMinor || 0) / 100;
  return {
    module: "beauty",
    id: card.serviceId,
    eyebrow: "Séduire Beauty",
    title: card.title,
    imageUri: resolveMediaUrl(card.image) ?? null,
    priceLabel: major > 0 ? money(major, card.currency) : null,
    metaLabel:
      [card.businessName, card.durationMinutes ? `${card.durationMinutes} min` : null]
        .filter(Boolean)
        .join(" · ") || null,
    href: card.businessId > 0 ? `/beauty/${card.businessId}` : `/beauty/book`,
  };
}

/** Parse any known product/service chat card; null if plain text. */
export function parseChatProductPreview(
  content: string | null | undefined,
): ChatProductPreview | null {
  if (!content) return null;
  const quote = parseWholesaleQuoteCard(content);
  if (quote) return fromWholesaleQuote(quote);
  const pay = parseWholesalePaymentCard(content);
  if (pay) return fromWholesalePayment(pay);
  const wholesale = parseWholesaleCard(content);
  if (wholesale) return fromWholesale(wholesale);
  const autoparts = parseAutopartsCard(content);
  if (autoparts) return fromAutoparts(autoparts);
  const services = parseServicesCard(content);
  if (services) return fromServices(services);
  const beauty = parseBeautyCard(content);
  if (beauty) return fromBeauty(beauty);
  return null;
}
