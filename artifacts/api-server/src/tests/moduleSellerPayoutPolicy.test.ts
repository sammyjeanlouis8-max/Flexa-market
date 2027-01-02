import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { MODULE_PAYOUT_MODULES, moduleSellerPayoutQuote, modulePayoutMetadata, verifyModuleSellerCharge,
  matchModuleTransfer, modulePayoutTransferGroup, verifyWholesaleWalletProof, moduleUsdSettlement, moduleRefundTarget } from "../lib/moduleSellerPayoutPolicy";
const quote = (module: typeof MODULE_PAYOUT_MODULES[number] = "autoparts", country = "United States") =>
  moduleSellerPayoutQuote({module,orderId:12,buyerId:7,sellerId:9,country,currency:"USD",
    chargedMinor:10000,frozenFeeMinor:1000,commissionBaseMinor:10000});
function charge(q = quote(), changes = {}, piChanges = {}) {
  return {id:"pi_qa", status:"succeeded",currency:"usd",amount:10000,amount_received:10000,livemode:false,
    metadata:modulePayoutMetadata(q), latest_charge:{id:"ch_qa",livemode:false,currency:"usd",amount:10000,
      amount_captured:10000,paid:true,captured:true,disputed:false,amount_refunded:0,refunded:false,...changes},
    ...piChanges} as unknown as Stripe.PaymentIntent;
}
describe("module seller payout policy", () => {
  it.each(MODULE_PAYOUT_MODULES)("freezes $90 seller net and verifies exact captured $100 for %s", (module) => {
    const q=quote(module);
    expect(q).toMatchObject({grossMinor:10000,commissionMinor:1000,sellerMinor:9000,route:"stripe_connect"});
    expect(verifyModuleSellerCharge(q,"pi_qa",charge(q))).toBe("ch_qa");
  });
  it("does not charge commission on separately stated seller delivery", () => {
    expect(moduleSellerPayoutQuote({module:"restaurant",orderId:12,buyerId:7,sellerId:9,country:"Haiti",
      currency:"USD",chargedMinor:11500,commissionBaseMinor:10000,frozenFeeMinor:1000})).toMatchObject({
        route:"fm_wallet",sellerMinor:10500,commissionMinor:1000});
  });
  it("reconciles the restaurant's frozen HTG-to-USD charge and fee without a live FX guess", () => {
    const q=moduleSellerPayoutQuote({module:"restaurant",orderId:12,buyerId:7,sellerId:9,country:"Haiti",
      currency:"USD",chargedMinor:10000,sourceCurrency:"HTG",sourceOnlineMinor:1300000,frozenFxRate:130,
      frozenFeeMinor:130000,commissionBaseMinor:1300000});
    expect(q.sellerMinor).toBe(9000);
    expect(q.commissionMinor).toBe(1000);
  });
  it("never credits non-USD funds to a USD wallet or accepts the old 7% fee", () => {
    const base={module:"wholesale" as const,orderId:12,buyerId:7,sellerId:9,country:"Haiti",
      currency:"USD",chargedMinor:10000,commissionBaseMinor:10000,frozenFeeMinor:1000};
    expect(()=>moduleSellerPayoutQuote({...base,currency:"HTG"})).toThrow();
    expect(()=>moduleSellerPayoutQuote({...base,frozenFeeMinor:700})).toThrow();
    expect(()=>moduleSellerPayoutQuote({...base,buyerId:9})).toThrow();
  });
  it.each([{disputed:true},{amount_refunded:1},{captured:false},{transfer:"tr_prior"},{amount_captured:9999}])(
    "rejects unsafe source charge %j",(change)=>expect(()=>verifyModuleSellerCharge(quote(),"pi_qa",charge(quote(),change))).toThrow());
  it("rejects a legacy payment, another seller, and a Stripe destination charge", () => {
    for (const pi of [{metadata:{}},{metadata:{...modulePayoutMetadata(quote()),modulePayoutSellerId:"100"}},
        {transfer_data:{destination:"acct_qa"}}]) {
      expect(()=>verifyModuleSellerCharge(quote(),"pi_qa",charge(quote(),{},pi))).toThrow();
    }
  });
  it("requires actual FM Card debit and prohibits foreign FM payout or duplicate debits", () => {
    const q=quote("wholesale","Haiti");
    const proof={payment_ref:"WPR-12",user_id:7,type:"wholesale_fm_card_debit",status:"completed",amount_usd:-100};
    expect(()=>verifyWholesaleWalletProof(q,"WPR-12",[proof])).not.toThrow();
    expect(()=>verifyWholesaleWalletProof(q,"WPR-12",[proof,proof])).toThrow();
    expect(()=>verifyWholesaleWalletProof(quote("wholesale"),"WPR-12",[proof])).toThrow();
    expect(()=>verifyWholesaleWalletProof(q,"WPR-12",[{...proof,amount_usd:-99}])).toThrow();
  });
  it("matches only one exact prior source-bound Stripe transfer", () => {
    const q=quote();
    const t={id:"tr_qa",destination:"acct_qa",source_transaction:"ch_qa",
      amount:9000,currency:"usd",transfer_group:modulePayoutTransferGroup(q),reversed:false,amount_reversed:0,
      metadata:modulePayoutMetadata(q)} as unknown as Stripe.Transfer;
    expect(matchModuleTransfer(q,"acct_qa","ch_qa",[],false)).toBeNull();
    expect(matchModuleTransfer(q,"acct_qa","ch_qa",[t],false)).toBe("tr_qa");
    expect(()=>matchModuleTransfer(q,"acct_qa","ch_qa",[t,t],false)).toThrow();
    expect(()=>matchModuleTransfer(q,"acct_qa","ch_other",[t],false)).toThrow();
    expect(()=>matchModuleTransfer(q,"acct_qa","ch_qa",[{...t,amount_reversed:1}],false)).toThrow();
  });
});


describe("module currency and refund recovery",()=>{
  it.each(["CAD","EUR","DOP"])("uses verified Stripe USD gross for %s, never nominal local units",currency=>{
    const q=moduleSellerPayoutQuote({module:"restaurant",orderId:12,buyerId:7,sellerId:9,country:"Haiti",
      currency,chargedMinor:10000,frozenFeeMinor:1000,commissionBaseMinor:10000});
    const bt={source:"ch_qa",currency:"usd",type:"charge",amount:7313,exchange_rate:0.7313} as Stripe.BalanceTransaction;
    expect(moduleUsdSettlement(q,"ch_qa",bt)).toMatchObject({currency:"USD",grossMinor:7313,commissionMinor:731,sellerMinor:6582});
    expect(()=>moduleUsdSettlement(q,"ch_other",bt)).toThrow();
    expect(()=>moduleUsdSettlement(q,"ch_qa",{...bt,currency:"eur"})).toThrow();
    expect(()=>moduleUsdSettlement(q,"ch_qa",{...bt,exchange_rate:null})).toThrow();
    expect(()=>verifyWholesaleWalletProof({...q,module:"wholesale"},"WPR-1",[])).toThrow();
  });
  it("rounds cumulative partial refunds and caps recovery at the actual seller payment",()=>{
    expect(moduleRefundTarget(10000,6582,3333)).toBe(2194);
    expect(moduleRefundTarget(10000,6582,10000)).toBe(6582);
    expect(moduleRefundTarget(10000,6582,0)).toBe(0);
    expect(()=>moduleRefundTarget(10000,6582,10001)).toThrow();
  });
});
