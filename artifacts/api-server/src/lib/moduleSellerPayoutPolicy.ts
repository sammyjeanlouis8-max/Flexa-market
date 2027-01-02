import type Stripe from "stripe";
import { moduleCommissionMinor } from "./moduleCommission";
import { STRIPE_SUPPORTED_CURRENCIES } from "./flexaCurrency";
import { digitalPayoutRoute } from "./digitalOrderSettlementPolicy";

export const MODULE_PAYOUT_VERSION = "module-v1";
export const MODULE_PAYOUT_MODULES = [
  "wholesale", "restaurant", "restaurant_reservation", "beauty", "services", "autoparts",
] as const;
export type ModulePayoutModule = typeof MODULE_PAYOUT_MODULES[number];
export type ModulePayoutQuote = {
  module: ModulePayoutModule;
  orderId: number;
  buyerId: number;
  sellerId: number;
  country: string;
  route: "fm_wallet" | "stripe_connect";
  currency: string;
  grossMinor: number;
  commissionMinor: number;
  sellerMinor: number;
};

export function moduleSellerPayoutQuote(input: {
  module: ModulePayoutModule; orderId: number; buyerId: number; sellerId: number;
  country: string; currency: string; chargedMinor: number;
  frozenFeeMinor: number; commissionBaseMinor: number;
  sourceCurrency?: string; sourceOnlineMinor?: number; frozenFxRate?: number;
}): ModulePayoutQuote {
  const { module, orderId, buyerId, sellerId, country, chargedMinor, frozenFeeMinor, commissionBaseMinor } = input;
  if (!MODULE_PAYOUT_MODULES.includes(module) || ![orderId,buyerId,sellerId].every(id => Number.isSafeInteger(id) && id > 0) || buyerId === sellerId) {
    throw new Error("Invalid module payout identity");
  }
  const currency = input.currency.toUpperCase();
  const route = digitalPayoutRoute(country);
  // FM Card is a USD wallet; never credit local currency at an invented rate.
  if (!route || !STRIPE_SUPPORTED_CURRENCIES.has(currency)) throw new Error("Module payout currency or country requires reconciliation");
  if (!Number.isSafeInteger(chargedMinor) || chargedMinor <= 0 ||
      !Number.isSafeInteger(frozenFeeMinor) || frozenFeeMinor < 0 ||
      moduleCommissionMinor(commissionBaseMinor) !== frozenFeeMinor) {
    throw new Error("Module payout does not match frozen 10% commission");
  }
  let fee=frozenFeeMinor;
  if (input.sourceCurrency && input.sourceCurrency.toUpperCase()!==currency) {
    const rate=input.frozenFxRate;
    const source=input.sourceOnlineMinor;
    if (!["restaurant","restaurant_reservation"].includes(module) || input.sourceCurrency.toUpperCase()!=="HTG" ||
        !rate || !Number.isFinite(rate) || rate<=0 || source===undefined || !Number.isSafeInteger(source) || source<frozenFeeMinor ||
        chargedMinor!==Math.max(1,Math.round(source/rate))) throw new Error("Frozen FX does not reconcile");
    fee=Math.round(frozenFeeMinor/rate);
  }
  if (fee>chargedMinor) throw new Error("Deposit below commission");
  return {module, orderId, buyerId, sellerId, country: country.trim().toLowerCase(), route, currency,
    grossMinor: chargedMinor, commissionMinor: fee, sellerMinor: chargedMinor - fee};
}

export function modulePayoutReference(quote: Pick<ModulePayoutQuote,"module"|"orderId">) {
  return `module-${quote.module}-${quote.orderId}-release`;
}
export function modulePayoutTransferGroup(quote: Pick<ModulePayoutQuote,"module"|"orderId">) {
  return `FM_MODULE_${quote.module.toUpperCase()}_${quote.orderId}`;
}
export function modulePayoutMetadata(quote: ModulePayoutQuote) {
  return { modulePayoutVersion: MODULE_PAYOUT_VERSION, modulePayoutModule: quote.module,
    modulePayoutOrderId: String(quote.orderId), modulePayoutBuyerId: String(quote.buyerId),
    modulePayoutSellerId: String(quote.sellerId), modulePayoutGrossMinor: String(quote.grossMinor),
    modulePayoutFeeMinor: String(quote.commissionMinor), modulePayoutNetMinor: String(quote.sellerMinor),
    modulePayoutCountry: quote.country, modulePayoutRoute: quote.route };
}

/** Only an independently verified direct platform charge can fund a new transfer.
 * A destination charge, legacy PI, refund, dispute or metadata mismatch is never
 * eligible for a second transfer. */
export function verifyModuleSellerCharge(quote: ModulePayoutQuote, intentId: string, intent: Stripe.PaymentIntent, allowRefunded = false): string {
  const metadata = modulePayoutMetadata(quote);
  const charge = intent.latest_charge;
  if (!intentId.startsWith("pi_") || intent.id !== intentId || intent.status !== "succeeded" ||
      intent.currency !== quote.currency.toLowerCase() || intent.amount !== quote.grossMinor ||
      intent.amount_received !== quote.grossMinor || intent.transfer_data ||
      !Object.entries(metadata).every(([key,value]) => intent.metadata[key] === value) ||
      !charge || typeof charge === "string" || !charge.id.startsWith("ch_") ||
      charge.livemode !== intent.livemode || charge.currency !== intent.currency ||
      charge.amount !== quote.grossMinor || charge.amount_captured !== quote.grossMinor ||
      !charge.paid || !charge.captured || charge.disputed || (!allowRefunded && (charge.amount_refunded !== 0 || charge.refunded)) || charge.transfer) {
    throw new Error("Module source charge missing, mismatched, refunded, disputed or already transferred");
  }
  return charge.id;
}

export function verifyWholesaleWalletProof(quote: ModulePayoutQuote, paymentRef: string, rows: readonly {
  payment_ref: string | null; user_id: number; type: string; status: string; amount_usd: number;
}[]) {
  const proof = rows[0];
  if (quote.currency !== "USD" || quote.module !== "wholesale" || quote.route !== "fm_wallet" || !paymentRef.startsWith("WPR-") ||
      rows.length !== 1 || !proof || proof.payment_ref !== paymentRef ||
      proof.user_id !== quote.buyerId || proof.type !== "wholesale_fm_card_debit" ||
      proof.status !== "completed" || Math.round(Number(proof.amount_usd) * 100) !== -quote.grossMinor) {
    throw new Error("Wholesale FM Card actual debit not verified");
  }
}

export function matchModuleTransfer(quote: ModulePayoutQuote, destination: string, sourceCharge: string,
  transfers: ReadonlyArray<Stripe.Transfer>, hasMore: boolean): string | null {
  if (!transfers.length && !hasMore) return null;
  const t = transfers[0];
  const dest = typeof t?.destination === "string" ? t.destination : t?.destination?.id;
  const source = typeof t?.source_transaction === "string" ? t.source_transaction : t?.source_transaction?.id;
  if (hasMore || transfers.length !== 1 || !t || dest !== destination || source !== sourceCharge ||
      t.amount !== quote.sellerMinor || t.currency !== quote.currency.toLowerCase() ||
      t.transfer_group !== modulePayoutTransferGroup(quote) || t.reversed || t.amount_reversed !== 0 ||
      t.metadata.modulePayoutOrderId !== String(quote.orderId) || t.metadata.modulePayoutModule !== quote.module ||
      t.metadata.modulePayoutSellerId !== String(quote.sellerId)) {
    throw new Error("Existing module transfer needs reconciliation");
  }
  return t.id;
}

/** Use the processor's captured USD gross, not a current or estimated FX rate.
 * Unsupported settlement currencies must remain held for reconciliation. */
export function moduleUsdSettlement(quote: ModulePayoutQuote, chargeId: string, bt: Stripe.BalanceTransaction): ModulePayoutQuote {
  const source=typeof bt.source==="string"?bt.source:bt.source?.id;
  if (source!==chargeId || bt.currency!=="usd" || bt.type!=="charge" ||
      !Number.isSafeInteger(bt.amount) || bt.amount<=0 ||
      (quote.currency==="USD" && bt.amount!==quote.grossMinor) ||
      (quote.currency!=="USD" && (!bt.exchange_rate || !Number.isFinite(bt.exchange_rate) || bt.exchange_rate<=0)) ||
      !Number.isSafeInteger(bt.amount*quote.commissionMinor)) throw new Error("Unverified USD settlement");
  const commissionMinor=Math.round(bt.amount*quote.commissionMinor/quote.grossMinor);
  return {...quote,currency:"USD",grossMinor:bt.amount,commissionMinor,sellerMinor:bt.amount-commissionMinor};
}

/** Cumulative seller share of succeeded refunds; never round individual refunds. */
export function moduleRefundTarget(originalGross: number, paidSellerMinor: number, refundedMinor: number) {
  if (![originalGross,paidSellerMinor,refundedMinor].every(Number.isSafeInteger) ||
    originalGross<=0 || paidSellerMinor<0 || refundedMinor<0 || refundedMinor>originalGross ||
    !Number.isSafeInteger(paidSellerMinor*refundedMinor)) throw new Error("Invalid module refund accounting");
  return Math.round(paidSellerMinor*refundedMinor/originalGross);
}
