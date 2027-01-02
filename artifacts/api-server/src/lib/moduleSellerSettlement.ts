import { db } from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { logger } from "./logger";
import { sql } from "drizzle-orm";
import type Stripe from "stripe";
import { moduleSellerPayoutQuote, modulePayoutMetadata, modulePayoutReference,
  modulePayoutTransferGroup, matchModuleTransfer, verifyModuleSellerCharge,
  verifyWholesaleWalletProof, type ModulePayoutModule, type ModulePayoutQuote } from "./moduleSellerPayoutPolicy";
import { recordEarnings } from "./sellerSettlementLedger";
import { getStripeOnlySellerCountryCode, supportsStandardConnectRoute, requireActiveStripeDestination } from "./usSellerPayoutPolicy";
import { digitalPayoutRoute } from "./digitalOrderSettlementPolicy";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Pick<Tx,"execute">;
type Source = {
  id: number; buyer_id: number; seller_id: number; country: string;
  currency: string; gross_minor: number; online_minor: number; fee_minor: number | null; fee_base_minor: number;
};

/** Snapshot only new, explicitly enabled module checkouts. No historical backfill. */
export function modulePayoutsEnabled() {
  return process.env.MODULE_SELLER_PAYOUTS_ENABLED === "true";
}
const one = <T>(result: unknown): T | undefined => (result as {rows:T[]}).rows[0];

async function loadSource(executor: Executor,module: ModulePayoutModule,id: number): Promise<Source | undefined> {
  const q = {
    wholesale: sql`SELECT p.id,p.buyer_id,p.seller_id,u.country,p.currency,
      p.amount_minor gross_minor,p.amount_minor online_minor,p.platform_commission_minor fee_minor,
      round(greatest(0,q.subtotal-q.discount_amount)*100)::int fee_base_minor
      FROM wholesale_payment_requests p JOIN wholesale_quotations q ON q.id=p.quotation_id JOIN users u ON u.id=p.seller_id
      WHERE p.id=${id}`,
    restaurant: sql`SELECT o.id,o.customer_id buyer_id,r.owner_id seller_id,u.country,o.currency,
      o.total_minor gross_minor,o.total_minor online_minor,o.platform_commission_minor fee_minor,o.subtotal_minor fee_base_minor
      FROM restaurant_orders o JOIN restaurants r ON r.id=o.restaurant_id JOIN users u ON u.id=r.owner_id WHERE o.id=${id}`,
    restaurant_reservation: sql`SELECT o.id,o.customer_id buyer_id,r.owner_id seller_id,u.country,o.currency,
      o.amount_due_minor gross_minor,o.amount_due_minor online_minor,o.platform_commission_minor fee_minor,o.commission_base_minor fee_base_minor
      FROM restaurant_reservations o JOIN restaurants r ON r.id=o.restaurant_id JOIN users u ON u.id=r.owner_id WHERE o.id=${id}`,
    beauty: sql`SELECT o.id,o.customer_id buyer_id,b.owner_id seller_id,u.country,o.currency,
      o.total_minor gross_minor,CASE WHEN o.payment_mode='deposit' THEN o.deposit_minor_snapshot ELSE o.total_minor END online_minor,
      o.flexa_fee_minor_snapshot fee_minor,o.price_minor_snapshot fee_base_minor
      FROM beauty_appointments o JOIN beauty_businesses b ON b.id=o.business_id JOIN users u ON u.id=b.owner_id WHERE o.id=${id}`,
    services: sql`SELECT o.id,o.customer_id buyer_id,b.owner_id seller_id,u.country,o.currency,
      o.total_minor gross_minor,o.total_minor online_minor,o.platform_commission_minor fee_minor,o.price_minor_snapshot fee_base_minor
      FROM services_bookings o JOIN services_businesses b ON b.id=o.business_id JOIN users u ON u.id=b.owner_id WHERE o.id=${id}`,
    autoparts: sql`SELECT o.id,o.buyer_id,o.seller_id,u.country,o.currency,
      o.total_minor gross_minor,o.total_minor online_minor,o.platform_commission_minor fee_minor,o.total_minor fee_base_minor
      FROM autoparts_orders o JOIN users u ON u.id=o.seller_id WHERE o.id=${id}`,
  }[module];
  return one<Source>(await executor.execute(q));
}

/** Only the server's frozen pricing and beneficiary may fund this claim.
 * Restaurant HTG conversions are deliberately not
 * accepted without their own frozen fee/FX reconciliation. */
export async function prepareModulePayout(executor: Executor,module: ModulePayoutModule,id: number,chargedMinor: number,
  currency: string, mode?: "full"|"deposit", frozenFxRate?:number|null): Promise<ModulePayoutQuote | null> {
  if (!modulePayoutsEnabled()) return null;
  const source = await loadSource(executor,module,id);
  if (!source || source.fee_minor === null || source.fee_base_minor===null) throw new Error("Missing frozen module payout pricing");
  const fx=source.currency.toUpperCase()!==currency.toUpperCase();
  if (module === "services" && mode === "deposit") {
    const deposit = one<{deposit_minor_snapshot:number}>(await executor.execute(sql`SELECT deposit_minor_snapshot FROM services_bookings WHERE id=${id}`));
    if (!deposit || deposit.deposit_minor_snapshot !== chargedMinor) throw new Error("Services deposit snapshot mismatch");
  } else if (!fx && source.online_minor !== chargedMinor) throw new Error("Module charge does not match snapshot");
  const quote=moduleSellerPayoutQuote({module,orderId:id,buyerId:source.buyer_id,sellerId:source.seller_id,
    country:source.country,currency,chargedMinor,frozenFeeMinor:source.fee_minor,commissionBaseMinor:source.fee_base_minor,
    sourceCurrency:source.currency,sourceOnlineMinor:source.online_minor,frozenFxRate:frozenFxRate??undefined});
  if (quote.route==="stripe_connect") {
    const seller=one<{stripe_account_id:string|null}>(await executor.execute(sql`SELECT stripe_account_id FROM users WHERE id=${quote.sellerId}`));
    await requireActiveStripeDestination(seller?.stripe_account_id,source.country);
  }
  return quote;
}

export async function storeModulePayout(executor: Executor, quote: ModulePayoutQuote | null, source: "stripe"|"fm_card", ref: string) {
  if (!quote) return;
  if ((source === "stripe" && !ref.startsWith("pi_")) ||
      (source === "fm_card" && (quote.module !== "wholesale" || quote.route !== "fm_wallet" || !ref.startsWith("WPR-")))) throw new Error("Invalid module payout funding reference");
  // Store the frozen beneficiary and amount; a different provider reference
  // after retried checkout needs explicit cancellation/reconciliation.
  const result = await executor.execute(sql`
    INSERT INTO module_seller_settlements(module,order_id,buyer_id,seller_id,country,route,currency,gross_minor,commission_minor,seller_minor,source,payment_ref)
    VALUES(${quote.module},${quote.orderId},${quote.buyerId},${quote.sellerId},${quote.country},${quote.route},${quote.currency},
      ${quote.grossMinor},${quote.commissionMinor},${quote.sellerMinor},${source},${ref})
    ON CONFLICT(module,order_id) DO UPDATE SET updated_at=now()
    WHERE module_seller_settlements.status='held' AND module_seller_settlements.payment_ref=excluded.payment_ref
      AND module_seller_settlements.buyer_id=excluded.buyer_id AND module_seller_settlements.seller_id=excluded.seller_id
      AND module_seller_settlements.country=excluded.country AND module_seller_settlements.route=excluded.route
      AND module_seller_settlements.currency=excluded.currency AND module_seller_settlements.gross_minor=excluded.gross_minor
      AND module_seller_settlements.commission_minor=excluded.commission_minor AND module_seller_settlements.seller_minor=excluded.seller_minor
      AND module_seller_settlements.source=excluded.source
    RETURNING module`);
  if (!one(result)) throw new Error("Conflicting frozen module settlement; reconciliation required");
}

type Claim = {
  module:ModulePayoutModule;order_id:number;buyer_id:number;seller_id:number;country:string;route:ModulePayoutQuote["route"];
  currency:string;gross_minor:number;commission_minor:number;seller_minor:number;source:"stripe"|"fm_card";
  payment_ref:string;status:string; stripe_destination:string|null; buyer_accepted_at:Date|null;
};

/** Re-read completion, payment reference, beneficiary and unresolved reports
 * from the module while holding the original order row lock. */
async function assertModuleReady(tx: Tx, claim: Claim) {
  const id=claim.order_id;
  const queries = {
    wholesale: sql`SELECT p.id,p.buyer_id,p.seller_id,p.payment_method_used payment_method,
      CASE WHEN p.payment_method_used='fm_card' THEN p.public_ref ELSE p.stripe_payment_intent_id END payment_ref,
      (p.status='paid' AND p.refund_id IS NULL AND o.status='delivered' AND o.paid_at IS NOT NULL AND o.delivered_at IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM wholesale_disputes d WHERE d.order_id=o.id AND d.status NOT IN ('resolved','rejected'))) ready
      FROM wholesale_payment_requests p JOIN wholesale_orders o ON o.payment_request_id=p.id AND o.id=p.order_id WHERE p.id=${id} FOR UPDATE OF p,o`,
    restaurant: sql`SELECT o.id,o.customer_id buyer_id,r.owner_id seller_id,'stripe' payment_method,o.stripe_payment_intent_id payment_ref,
      (o.payment_status='paid' AND o.status IN ('completed','delivered') AND o.pin_confirmed_at IS NOT NULL
       AND NOT EXISTS(SELECT 1 FROM restaurant_reports d WHERE d.order_id=o.id AND d.status NOT IN ('resolved','dismissed'))) ready
      FROM restaurant_orders o JOIN restaurants r ON r.id=o.restaurant_id WHERE o.id=${id} FOR UPDATE OF o`,
    restaurant_reservation: sql`SELECT o.id,o.customer_id buyer_id,r.owner_id seller_id,'stripe' payment_method,o.stripe_payment_intent_id payment_ref,
      (o.status='completed' AND o.payment_status='paid' AND NOT EXISTS(SELECT 1 FROM restaurant_reports d WHERE d.reporter_id=o.customer_id AND d.restaurant_id=o.restaurant_id AND d.status NOT IN ('resolved','dismissed'))) ready FROM restaurant_reservations o JOIN restaurants r ON r.id=o.restaurant_id WHERE o.id=${id} FOR UPDATE OF o`,
    beauty: sql`SELECT o.id,o.customer_id buyer_id,b.owner_id seller_id,'stripe' payment_method,o.stripe_payment_intent_id payment_ref,
      (o.payment_status IN ('paid','deposit_paid') AND o.status='completed' AND o.completed_at IS NOT NULL
       AND NOT EXISTS(SELECT 1 FROM beauty_reports d WHERE d.appointment_id=o.id AND d.status NOT IN ('resolved','dismissed'))) ready
      FROM beauty_appointments o JOIN beauty_businesses b ON b.id=o.business_id WHERE o.id=${id} FOR UPDATE OF o`,
    services: sql`SELECT o.id,o.customer_id buyer_id,b.owner_id seller_id,'stripe' payment_method,o.stripe_payment_intent_id payment_ref,
      (o.payment_status IN ('paid','deposit_paid') AND o.status='completed' AND o.completed_at IS NOT NULL AND o.dispute_opened_at IS NULL
       AND NOT EXISTS(SELECT 1 FROM services_reports d WHERE d.booking_id=o.id AND d.status NOT IN ('resolved','dismissed'))) ready
      FROM services_bookings o JOIN services_businesses b ON b.id=o.business_id WHERE o.id=${id} FOR UPDATE OF o`,
    autoparts: sql`SELECT o.id,o.buyer_id,o.seller_id,'stripe' payment_method,o.stripe_payment_intent_id payment_ref,
      (o.payment_status='paid' AND o.status='delivered' AND o.delivered_at IS NOT NULL
       AND NOT EXISTS(SELECT 1 FROM autoparts_reports d WHERE d.reporter_id=o.buyer_id AND (d.listing_id=o.listing_id OR d.store_id=o.store_id)
           AND d.status NOT IN ('resolved','dismissed'))) ready
      FROM autoparts_orders o WHERE o.id=${id} FOR UPDATE OF o`,
  };
  const row=one<{buyer_id:number;seller_id:number;payment_method:string;payment_ref:string;ready:boolean}>(await tx.execute(queries[claim.module]));
  if (!row?.ready || row.buyer_id!==claim.buyer_id || row.seller_id!==claim.seller_id ||
      row.payment_method!==claim.source || row.payment_ref!==claim.payment_ref) throw new Error("Module completion/payment/dispute not verified");
}

/** Intended for an authenticated buyer confirmation route; never treat seller
 * completion or a generic review as authorization to release funds. */
export async function authorizeModulePayout(tx: Tx,module:ModulePayoutModule,id:number,buyerId:number) {
  if (!modulePayoutsEnabled()) throw new Error("Module payout disabled");
  const claim=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE module=${module} AND order_id=${id} FOR UPDATE`));
  if (!claim || claim.buyer_id!==buyerId || claim.status!=="held") throw new Error("No held payout for buyer");
  await assertModuleReady(tx,claim);
  await tx.execute(sql`UPDATE module_seller_settlements SET buyer_accepted_at=COALESCE(buyer_accepted_at,now()),updated_at=now()
    WHERE module=${module} AND order_id=${id} AND status='held'`);
}

/** Release only a paid, completed, uncontested source. For goods and meal
 * reservations explicit buyer receipt authorization is required. Restaurant
 * order PIN and completed Beauty/local service are their own completion proof. */
export async function settleVerifiedModulePayout(tx: Tx,claim: Claim,stripe: Stripe | null) {
  if (!modulePayoutsEnabled() || process.env.MODULE_SELLER_RELEASE_ENABLED!=="true" || claim.status!=="held") throw new Error("Module payout disabled or not held");
  const quote:ModulePayoutQuote={module:claim.module,orderId:claim.order_id,buyerId:claim.buyer_id,sellerId:claim.seller_id,
    country:claim.country,route:claim.route,currency:claim.currency,grossMinor:claim.gross_minor,
    commissionMinor:claim.commission_minor,sellerMinor:claim.seller_minor};
  if (quote.currency!=="USD" || ![quote.grossMinor,quote.commissionMinor,quote.sellerMinor].every(Number.isSafeInteger) ||
      quote.commissionMinor<0 || quote.sellerMinor<0 || quote.grossMinor<=0 ||
      quote.grossMinor!==quote.commissionMinor+quote.sellerMinor) throw new Error("Invalid settlement accounting");
  // Caller is never allowed to supply a fabricated/stale claim: re-lock it.
  const stored=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE module=${quote.module} AND order_id=${quote.orderId} FOR UPDATE`));
  if (!stored || stored.status!=="held" || (["wholesale","autoparts","restaurant_reservation"].includes(claim.module) && !stored.buyer_accepted_at) ||
      Object.keys(claim).some(k => !["updated_at","created_at","buyer_accepted_at"].includes(k) &&
      stored[k as keyof Claim]!==claim[k as keyof Claim])) throw new Error("Module settlement changed or not buyer-authorized");
  // Fail closed if DB read fails; don't use an emergency flag cache.
  const freeze=one<{value:string}>(await tx.execute(sql`SELECT value FROM platform_settings WHERE key='emergency_freeze_payouts'`));
  if (["1","true","yes","on"].includes(String(freeze?.value??"").trim().toLowerCase())) throw new Error("Module payouts frozen");
  await assertModuleReady(tx,stored);
  const seller=one<{country:string;stripe_account_id:string|null;stripe_account_status:string}>(await tx.execute(sql`
    SELECT country,stripe_account_id,stripe_account_status FROM users WHERE id=${quote.sellerId} FOR SHARE`));
  if (!seller?.country || seller.country.trim().toLowerCase()!==quote.country || digitalPayoutRoute(seller.country)!==quote.route) throw new Error("Beneficiary country changed");
  let chargeId: string | null=null;
  if (claim.source==="stripe") {
    if (!stripe) throw new Error("Stripe client unavailable");
    const pi=await stripe.paymentIntents.retrieve(claim.payment_ref,{expand:["latest_charge"]});
    chargeId=verifyModuleSellerCharge(quote,claim.payment_ref,pi);
  } else {
    const debits=(await tx.execute(sql`SELECT payment_ref,user_id,type,status,amount_usd FROM wallet_transactions WHERE payment_ref=${claim.payment_ref}`) as unknown as {rows:Parameters<typeof verifyWholesaleWalletProof>[2]}).rows;
    verifyWholesaleWalletProof(quote,claim.payment_ref,debits);
  }
  let transferId: string|null=null;
  if (quote.sellerMinor>0 && quote.route==="stripe_connect") {
    const destination=seller.stripe_account_id;
    if (!stripe || !destination || !chargeId || seller.stripe_account_status!=="active" || (claim.stripe_destination && claim.stripe_destination!==destination)) throw new Error("Seller Stripe not ready");
    const account=await stripe.accounts.retrieve(destination);
    const country=getStripeOnlySellerCountryCode(seller.country);
    if (!country || account.country!==country || !supportsStandardConnectRoute(process.env.STRIPE_PLATFORM_COUNTRY||"US",country)
      || account.capabilities?.transfers!=="active" || !account.payouts_enabled || account.tos_acceptance?.service_agreement==="recipient") throw new Error("Seller Stripe country or account not ready");
    const group=modulePayoutTransferGroup(quote);
    const existing=await stripe.transfers.list({transfer_group:group,limit:100});
    transferId=matchModuleTransfer(quote,destination,chargeId,existing.data,existing.has_more);
    if (!transferId) {
      const transfer=await stripe.transfers.create({amount:quote.sellerMinor,currency:"usd",destination,
        source_transaction:chargeId,transfer_group:group,metadata:modulePayoutMetadata(quote)},
        {idempotencyKey:modulePayoutReference(quote)});
      transferId=matchModuleTransfer(quote,destination,chargeId,[transfer],false);
    }
  }
  if (quote.sellerMinor>0) {
    await recordEarnings(tx,quote.sellerId,quote.sellerMinor/100,"sale_earnings",modulePayoutReference(quote),
      `Module seller earnings ${quote.module} #${quote.orderId}`,quote.route==="fm_wallet");
  }
  await tx.execute(sql`UPDATE module_seller_settlements SET status='paid',stripe_transfer_id=${transferId},updated_at=now()
    WHERE module=${quote.module} AND order_id=${quote.orderId} AND status='held'`);
}

/** Immediate completion hook, also retried by the existing API process.
 * Disabled unless both flags are deliberately enabled after QA. */
export async function tryReleaseModulePayout(module:ModulePayoutModule,id:number, buyerId?:number) {
  if (!modulePayoutsEnabled()) return;
  try {
    if (buyerId!==undefined) {
      // Commit receipt independently so a transient Stripe error cannot erase it.
      await db.transaction(async tx=>{
        const claim=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE module=${module} AND order_id=${id} FOR UPDATE`));
        if (claim?.status==="held") await authorizeModulePayout(tx,module,id,buyerId);
      });
    }
    if (process.env.MODULE_SELLER_RELEASE_ENABLED!=="true") return;
    await db.transaction(async tx=>{
      const claim=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE module=${module} AND order_id=${id} FOR UPDATE`));
      if (!claim || claim.status!=="held") return;
      await settleVerifiedModulePayout(tx,claim,claim.source==="stripe"?await getStripeClient():null);
    });
  } catch (err) {
    // Held claim can be retried; never report a transfer as successful without
    // the verified provider result and completed ledger.
    logger.warn({module,orderId:id,error:err instanceof Error?err.message.slice(0,120):"unknown"},"Module seller payout deferred");
    await db.execute(sql`UPDATE module_seller_settlements SET updated_at=now() WHERE module=${module} AND order_id=${id} AND status='held'`).catch(()=>undefined);
  }
}

let sweeping=false;
export async function sweepModuleSellerPayouts() {
  if (!modulePayoutsEnabled() || process.env.MODULE_SELLER_RELEASE_ENABLED!=="true" || sweeping) return;
  sweeping=true;
  try {
    // Eligible source filtering prevents old unpaid or incomplete claims from
    // starving newly completed claims. Full verification is repeated under lock.
    const candidates=(await db.execute(sql`
      SELECT s.module,s.order_id FROM module_seller_settlements s
      WHERE s.status='held' AND (
        (s.module IN ('wholesale','autoparts','restaurant_reservation') AND s.buyer_accepted_at IS NOT NULL)
        OR (s.module='restaurant' AND EXISTS(SELECT 1 FROM restaurant_orders o WHERE o.id=s.order_id AND o.payment_status='paid' AND o.pin_confirmed_at IS NOT NULL AND o.status IN ('completed','delivered')))
        OR (s.module='beauty' AND EXISTS(SELECT 1 FROM beauty_appointments o WHERE o.id=s.order_id AND o.payment_status IN ('paid','deposit_paid') AND o.status='completed'))
        OR (s.module='services' AND EXISTS(SELECT 1 FROM services_bookings o WHERE o.id=s.order_id AND o.payment_status IN ('paid','deposit_paid') AND o.status='completed'))
      ) ORDER BY s.updated_at LIMIT 30
    `) as unknown as {rows:Array<{module:ModulePayoutModule;order_id:number}>}).rows;
    for (const candidate of candidates) await tryReleaseModulePayout(candidate.module,candidate.order_id);
  } finally { sweeping=false; }
}
