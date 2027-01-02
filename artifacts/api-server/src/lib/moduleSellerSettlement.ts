import { db } from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { logger } from "./logger";
import { sql } from "drizzle-orm";
import type Stripe from "stripe";
import { moduleSellerPayoutQuote, modulePayoutMetadata, modulePayoutReference,
  modulePayoutTransferGroup, matchModuleTransfer, verifyModuleSellerCharge,
  verifyWholesaleWalletProof, moduleUsdSettlement, moduleRefundTarget, type ModulePayoutModule, type ModulePayoutQuote } from "./moduleSellerPayoutPolicy";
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
      (source === "fm_card" && (quote.module !== "wholesale" || quote.route !== "fm_wallet" || quote.currency !== "USD" || !ref.startsWith("WPR-")))) throw new Error("Invalid module payout funding reference");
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
  stripe_charge_id:string|null; stripe_transfer_id:string|null; settlement_seller_minor:number|null;
  settlement_gross_minor:number|null; recovery_pending:number; recovered_minor:number; recovery_target_minor:number;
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
  if (!/^[A-Z]{3}$/.test(quote.currency) || ![quote.grossMinor,quote.commissionMinor,quote.sellerMinor].every(Number.isSafeInteger) ||
      quote.commissionMinor<0 || quote.sellerMinor<0 || quote.grossMinor<=0 ||
      quote.grossMinor!==quote.commissionMinor+quote.sellerMinor) throw new Error("Invalid settlement accounting");
  // Caller is never allowed to supply a fabricated/stale claim: re-lock it.
  const stored=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE module=${quote.module} AND order_id=${quote.orderId} FOR UPDATE`));
  if (!stored || stored.status!=="held" || stored.recovery_pending===1 || (["wholesale","autoparts","restaurant_reservation"].includes(claim.module) && !stored.buyer_accepted_at) ||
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
  let settlement=quote;
  if (claim.source==="stripe") {
    if (!stripe) throw new Error("Stripe client unavailable");
    const pi=await stripe.paymentIntents.retrieve(claim.payment_ref,{expand:["latest_charge"]});
    chargeId=verifyModuleSellerCharge(quote,claim.payment_ref,pi);
    if (quote.currency!=="USD") {
      const charge=pi.latest_charge as Stripe.Charge;
      const btId=typeof charge.balance_transaction==="string"?charge.balance_transaction:charge.balance_transaction?.id;
      if (!btId) throw new Error("Charge FX settlement not available");
      settlement=moduleUsdSettlement(quote,chargeId,await stripe.balanceTransactions.retrieve(btId));
    }
  } else {
    const debits=(await tx.execute(sql`SELECT payment_ref,user_id,type,status,amount_usd FROM wallet_transactions WHERE payment_ref=${claim.payment_ref}`) as unknown as {rows:Parameters<typeof verifyWholesaleWalletProof>[2]}).rows;
    verifyWholesaleWalletProof(quote,claim.payment_ref,debits);
  }
  let transferId: string|null=null;
  if (settlement.sellerMinor>0 && quote.route==="stripe_connect") {
    const destination=seller.stripe_account_id;
    if (!stripe || !destination || !chargeId || seller.stripe_account_status!=="active" || (claim.stripe_destination && claim.stripe_destination!==destination)) throw new Error("Seller Stripe not ready");
    const account=await stripe.accounts.retrieve(destination);
    const country=getStripeOnlySellerCountryCode(seller.country);
    if (!country || account.country!==country || !supportsStandardConnectRoute(process.env.STRIPE_PLATFORM_COUNTRY||"US",country)
      || account.capabilities?.transfers!=="active" || !account.payouts_enabled || account.tos_acceptance?.service_agreement==="recipient") throw new Error("Seller Stripe country or account not ready");
    const group=modulePayoutTransferGroup(quote);
    const existing=await stripe.transfers.list({transfer_group:group,limit:100});
    transferId=matchModuleTransfer(settlement,destination,chargeId,existing.data,existing.has_more);
    if (!transferId) {
      const transfer=await stripe.transfers.create({amount:settlement.sellerMinor,currency:"usd",destination,
        source_transaction:chargeId,transfer_group:group,metadata:modulePayoutMetadata(quote)},
        {idempotencyKey:modulePayoutReference(quote)});
      transferId=matchModuleTransfer(settlement,destination,chargeId,[transfer],false);
    }
  }
  if (settlement.sellerMinor>0) {
    await recordEarnings(tx,quote.sellerId,settlement.sellerMinor/100,"sale_earnings",modulePayoutReference(quote),
      `Module seller earnings ${quote.module} #${quote.orderId}`,quote.route==="fm_wallet");
  }
  await tx.execute(sql`UPDATE module_seller_settlements SET status='paid',stripe_transfer_id=${transferId},stripe_charge_id=${chargeId},stripe_destination=${quote.route === 'stripe_connect' ? seller.stripe_account_id : null},settlement_gross_minor=${settlement.grossMinor},settlement_seller_minor=${settlement.sellerMinor},updated_at=now()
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
    const pending=(await db.execute(sql`SELECT payment_ref,source FROM module_seller_settlements
      WHERE recovery_pending=1 AND status IN ('paid','held')
      ORDER BY updated_at LIMIT 20`) as unknown as {rows:Array<{payment_ref:string;source:string}>}).rows;
    for (const row of pending) {
      try { if(row.source==="fm_card") await recoverWholesaleFmCardRefund(row.payment_ref);
        else await recoverModuleRefund(row.payment_ref,await getStripeClient()); }
      catch (err) {
        logger.warn({error:err instanceof Error?err.message.slice(0,120):"unknown"},"Module refund recovery deferred");
        await db.execute(sql`UPDATE module_seller_settlements SET updated_at=now() WHERE payment_ref=${row.payment_ref}`);
      }
    }
  } finally { sweeping=false; }
}

/** Signed Stripe webhook only schedules verification. No webhook amount is trusted. */
export async function queueModuleRefund(intent: string | Stripe.PaymentIntent | null) {
  if (!modulePayoutsEnabled()) return;
  const ref=typeof intent==="string"?intent:intent?.id;
  if (!ref?.startsWith("pi_")) return;
  await db.execute(sql`UPDATE module_seller_settlements SET recovery_pending=1,updated_at=now()
    WHERE payment_ref=${ref} AND source='stripe' AND status IN ('held','paid')`);
}

export async function recoverModuleRefund(ref:string,stripe:Stripe) {
  if (!modulePayoutsEnabled() || process.env.MODULE_SELLER_RELEASE_ENABLED!=="true") return;
  await db.transaction(async tx=>{
    const row=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE payment_ref=${ref} FOR UPDATE`));
    if (!row || row.source!=="stripe" || row.recovery_pending!==1 || !["held","paid"].includes(row.status)) return;
    const quote:ModulePayoutQuote={module:row.module,orderId:row.order_id,buyerId:row.buyer_id,sellerId:row.seller_id,
      country:row.country,route:row.route,currency:row.currency,grossMinor:row.gross_minor,
      commissionMinor:row.commission_minor,sellerMinor:row.seller_minor};
    const pi=await stripe.paymentIntents.retrieve(ref,{expand:["latest_charge"]});
    const chargeId=verifyModuleSellerCharge(quote,ref,pi,true);
    const charge=pi.latest_charge as Stripe.Charge;
    let refunded=0;
    for await(const r of stripe.refunds.list({charge:chargeId,limit:100})){
      const source=typeof r.charge==="string"?r.charge:r.charge?.id;
      if(source!==chargeId || r.currency!==pi.currency || !Number.isSafeInteger(r.amount) || r.amount<=0) throw new Error("Refund proof mismatch");
      if(r.status==="succeeded") refunded+=r.amount;
      else if(r.status!=="failed" && r.status!=="canceled") throw new Error("Refund pending provider confirmation");
    }
    if(refunded!==charge.amount_refunded || refunded>quote.grossMinor) throw new Error("Refund totals not reconciled");
    if(row.status==="held"){
      await tx.execute(sql`UPDATE module_seller_settlements SET status=${refunded>0?"review":"held"},recovery_pending=0,updated_at=now() WHERE payment_ref=${ref}`);
      return;
    }
    if(row.stripe_charge_id!==chargeId || row.settlement_seller_minor===null ||
      row.settlement_gross_minor===null) throw new Error("Paid module settlement proof missing");
    const target=moduleRefundTarget(quote.grossMinor,row.settlement_seller_minor,refunded);
    if(target<row.recovered_minor) throw new Error("Refund recovery cannot go backwards");
    // Persist the unresolved amount even if funds are unavailable.
    await tx.execute(sql`UPDATE module_seller_settlements SET recovery_target_minor=${target},updated_at=now() WHERE payment_ref=${ref}`);
    if(row.route==="fm_wallet") await lockModuleWalletRecovery(tx,row.seller_id);
    const amount=target-row.recovered_minor;
    if(amount>0){
      const key=`module-recovery-${row.module}-${row.order_id}-${target}`;
      if(row.route==="stripe_connect"){
        if(!row.stripe_transfer_id || !row.stripe_destination) throw new Error("Transfer proof missing");
        const t=await stripe.transfers.retrieve(row.stripe_transfer_id);
        const source=typeof t.source_transaction==="string"?t.source_transaction:t.source_transaction?.id;
        const dest=typeof t.destination==="string"?t.destination:t.destination?.id;
        if(t.id!==row.stripe_transfer_id || source!==chargeId || dest!==row.stripe_destination ||
          t.currency!=="usd" || t.amount!==row.settlement_seller_minor || t.livemode!==pi.livemode ||
          t.transfer_group!==modulePayoutTransferGroup(quote) ||
          !Object.entries(modulePayoutMetadata(quote)).every(([k,v])=>t.metadata[k]===v)) throw new Error("Recovery transfer mismatch");
        // Reconcile previously committed provider reversals before attempting another.
        let recovered=row.recovered_minor;
        if(t.amount_reversed!==recovered){
          let proof=0;
          for await(const r of stripe.transfers.listReversals(t.id,{limit:100})){
            const end=Number(r.metadata?.moduleRecoveryTarget);
            if(r.currency==="usd" && Number.isSafeInteger(end) && end>recovered && end<=target &&
              r.metadata?.recoveryKey===`module-recovery-${row.module}-${row.order_id}-${end}`) proof+=r.amount;
          }
          if(recovered+proof!==t.amount_reversed || t.amount_reversed>target) throw new Error("Unreconciled reversal");
          recovered=t.amount_reversed;
        }
        const remaining=target-recovered;
        if(remaining>0){
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${row.stripe_destination},936))`);
          const balance=await stripe.balance.retrieve({}, {stripeAccount:row.stripe_destination});
          if(balance.livemode!==pi.livemode || (balance.available.find(b=>b.currency==="usd")?.amount??0)<remaining) {
            await tx.execute(sql`UPDATE module_seller_settlements SET recovered_minor=${recovered} WHERE payment_ref=${ref}`);
            return;
          }
          const reversal=await stripe.transfers.createReversal(t.id,{amount:remaining,metadata:{recoveryKey:key,moduleRecoveryTarget:String(target)}},{idempotencyKey:key});
          if(reversal.amount!==remaining || reversal.currency!=="usd" || !reversal.id) throw new Error("Reversal receipt mismatch");
        }
      }else{
        const credit=one<{user_id:number;amount_usd:number;type:string;status:string}>(await tx.execute(sql`SELECT user_id,amount_usd,type,status FROM wallet_transactions WHERE payment_ref=${modulePayoutReference(quote)}`));
        if(!credit || credit.user_id!==row.seller_id || credit.type!=="sale_earnings" || credit.status!=="completed" ||
          Math.round(credit.amount_usd*100)!==row.settlement_seller_minor) throw new Error("Wallet credit proof missing");
        const debited=one<{user_id:number}>(await tx.execute(sql`UPDATE promo_wallets SET balance_usd=(round(balance_usd::numeric*100)-${amount})/100,updated_at=now()
          WHERE user_id=${row.seller_id} AND round(balance_usd::numeric*100)>=${amount} RETURNING user_id`));
        if(!debited) return; // explicit outstanding target remains pending, no negative wallet
        await tx.execute(sql`INSERT INTO wallet_transactions(user_id,type,amount_usd,payment_ref,status,note)
          VALUES(${row.seller_id},'module_refund_recovery',${-amount/100},${key},'completed','Verified module refund recovery')`);
      }
    }
    await tx.execute(sql`UPDATE module_seller_settlements SET recovered_minor=${target},recovery_pending=0,updated_at=now() WHERE payment_ref=${ref}`);
  });
}

/** Serialize seller withdrawals and wallet recoveries on the same beneficiary. */
export async function lockModuleWalletRecovery(tx:Tx,userId:number) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(956,${userId}::int)`);
}
export async function moduleWalletRecoveryOutstanding(tx:Tx,userId:number) {
  if(!modulePayoutsEnabled()) return false;
  await lockModuleWalletRecovery(tx,userId);
  return !!one(await tx.execute(sql`SELECT 1 FROM module_seller_settlements
    WHERE seller_id=${userId} AND route='fm_wallet' AND status='paid' AND recovery_pending=1 LIMIT 1`));
}
function quoteFromClaim(row:Claim):ModulePayoutQuote {
  return {module:row.module,orderId:row.order_id,buyerId:row.buyer_id,sellerId:row.seller_id,country:row.country,
    route:row.route,currency:row.currency,grossMinor:row.gross_minor,commissionMinor:row.commission_minor,sellerMinor:row.seller_minor};
}
async function recoverFmSellerInTx(tx:Tx,row:Claim) {
  const q=quoteFromClaim(row);
  const refundRef=`${row.payment_ref}:refund`;
  const proof=one<{user_id:number;type:string;status:string;amount_usd:number}>(await tx.execute(sql`SELECT user_id,type,status,amount_usd FROM wallet_transactions WHERE payment_ref=${refundRef}`));
  if(!proof || proof.user_id!==row.buyer_id || proof.type!=="wholesale_fm_card_refund" || proof.status!=="completed" ||
      Math.round(proof.amount_usd*100)!==row.gross_minor) throw new Error("FM Card buyer refund not verified");
  if(row.settlement_seller_minor!==q.sellerMinor || row.recovery_target_minor!==q.sellerMinor) throw new Error("FM Card seller recovery mismatch");
  const credit=one<{user_id:number;type:string;status:string;amount_usd:number}>(await tx.execute(sql`SELECT user_id,type,status,amount_usd FROM wallet_transactions WHERE payment_ref=${modulePayoutReference(q)}`));
  if(q.sellerMinor>0 && (!credit || credit.user_id!==row.seller_id || credit.type!=="sale_earnings" || credit.status!=="completed" ||
      Math.round(credit.amount_usd*100)!==q.sellerMinor)) throw new Error("FM Card seller credit not verified");
  const remaining=q.sellerMinor-row.recovered_minor;
  if(remaining<0) throw new Error("Invalid FM Card recovery total");
  let recovered=row.recovered_minor;
  if(remaining>0){
    const wallet=one<{balance_usd:number}>(await tx.execute(sql`SELECT balance_usd FROM promo_wallets WHERE user_id=${row.seller_id} FOR UPDATE`));
    const amount=Math.min(remaining,Math.max(0,Math.round(Number(wallet?.balance_usd??0)*100)));
    if(amount>0){
      recovered+=amount;
      await tx.execute(sql`UPDATE promo_wallets SET balance_usd=(round(balance_usd::numeric*100)-${amount})/100,updated_at=now() WHERE user_id=${row.seller_id}`);
      await tx.execute(sql`INSERT INTO wallet_transactions(user_id,type,amount_usd,payment_ref,status,note)
        VALUES(${row.seller_id},'module_refund_recovery',${-amount/100},${`module-recovery-wholesale-${row.order_id}-${recovered}`},'completed','Verified FM Card buyer refund recovery')`);
    }
  }
  await tx.execute(sql`UPDATE module_seller_settlements SET recovered_minor=${recovered},recovery_pending=${recovered===q.sellerMinor?0:1},updated_at=now()
    WHERE module='wholesale' AND order_id=${row.order_id}`);
}

/** Invoked only within the existing staff-authorized full refund transition.
 * New FM Card claims only. Historical untracked FM Card payments require review. */
export async function refundWholesaleFmCardInTx(tx:Tx,requestId:number,orderId:number,expectedStatus:string) {
  if(!modulePayoutsEnabled()) return false;
  const row=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE module='wholesale' AND order_id=${requestId} FOR UPDATE`));
  const payment=one<{buyer_id:number;seller_id:number;public_ref:string;amount_minor:number;currency:string;status:string;payment_method_used:string;refund_id:string|null;order_status:string}>(await tx.execute(sql`
    SELECT p.buyer_id,p.seller_id,p.public_ref,p.amount_minor,p.currency,p.status,p.payment_method_used,p.refund_id,o.status order_status
    FROM wholesale_payment_requests p JOIN wholesale_orders o ON o.id=p.order_id AND o.payment_request_id=p.id
    WHERE p.id=${requestId} AND o.id=${orderId} FOR UPDATE OF p,o`));
  if(!payment || payment.order_status!==expectedStatus) throw new Error("Refund order changed");
  if(payment.payment_method_used!=="fm_card") return false;
  if(!row || row.source!=="fm_card" || !["held","paid"].includes(row.status) ||
      payment.status!=="paid" || payment.refund_id || payment.public_ref!==row.payment_ref ||
      payment.buyer_id!==row.buyer_id || payment.seller_id!==row.seller_id || payment.amount_minor!==row.gross_minor ||
      payment.currency!=="USD") throw new Error("Unverified FM Card refund; manual reconciliation required");
  await lockModuleWalletRecovery(tx,row.seller_id);
  const q=quoteFromClaim(row);
  const debits=(await tx.execute(sql`SELECT payment_ref,user_id,type,status,amount_usd FROM wallet_transactions WHERE payment_ref=${row.payment_ref}`) as unknown as {rows:Parameters<typeof verifyWholesaleWalletProof>[2]}).rows;
  verifyWholesaleWalletProof(q,row.payment_ref,debits);
  const refundRef=`${row.payment_ref}:refund`;
  await tx.execute(sql`INSERT INTO wallet_transactions(user_id,type,amount_usd,payment_ref,status,note)
    VALUES(${row.buyer_id},'wholesale_fm_card_refund',${row.gross_minor/100},${refundRef},'completed','Verified wholesale FM Card full refund')`);
  await tx.execute(sql`INSERT INTO promo_wallets(user_id,balance_usd) VALUES(${row.buyer_id},${row.gross_minor/100})
    ON CONFLICT(user_id) DO UPDATE SET balance_usd=promo_wallets.balance_usd+excluded.balance_usd,updated_at=now()`);
  await tx.execute(sql`UPDATE wholesale_payment_requests SET status='refunded',refund_id=${refundRef},refunded_at=now(),updated_at=now()
    WHERE id=${requestId}`);
  if(row.status==="paid") {
    await tx.execute(sql`UPDATE module_seller_settlements SET recovery_target_minor=${q.sellerMinor},recovery_pending=1,updated_at=now()
      WHERE module='wholesale' AND order_id=${requestId}`);
    await recoverFmSellerInTx(tx,{...row,recovery_target_minor:q.sellerMinor});
  } else {
    await tx.execute(sql`UPDATE module_seller_settlements SET status='cancelled',updated_at=now() WHERE module='wholesale' AND order_id=${requestId}`);
  }
  return true;
}
export async function recoverWholesaleFmCardRefund(ref:string) {
  if(!modulePayoutsEnabled() || process.env.MODULE_SELLER_RELEASE_ENABLED!=="true") return;
  await db.transaction(async tx=>{
    const row=one<Claim>(await tx.execute(sql`SELECT * FROM module_seller_settlements WHERE payment_ref=${ref} FOR UPDATE`));
    if(!row || row.module!=="wholesale" || row.source!=="fm_card" || row.status!=="paid" || row.recovery_pending!==1) return;
    await lockModuleWalletRecovery(tx,row.seller_id);
    await recoverFmSellerInTx(tx,row);
  });
}
