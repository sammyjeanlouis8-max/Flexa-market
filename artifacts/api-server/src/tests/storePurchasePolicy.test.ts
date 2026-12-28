import { afterEach, expect, it, vi } from "vitest";
import { verifyNativeVideoBoostPurchase } from "../lib/nativeVideoBoostPurchase";
import { cancellationCreditUsd, nativeCampaignPayment, subscriptionEnvironmentAllowed } from "../lib/storePurchasePolicy";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const request = { userId: 71, productId: "com.flexamarket.mobile.boost.video.1day", transactionId: "tx/1" };

it("accepts verified production subscriptions and restricts sandbox to exact QA IDs", () => {
  vi.stubEnv("REVENUECAT_SANDBOX_USER_IDS", "7, 71");
  expect(subscriptionEnvironmentAllowed("SANDBOX", 71)).toBe(true);
  expect(subscriptionEnvironmentAllowed("PRODUCTION", 1)).toBe(true);
  for (const env of ["SANDBOX", "test", "production", "", undefined]) {
    expect(subscriptionEnvironmentAllowed(env, 1)).toBe(false);
  }
  vi.stubEnv("REVENUECAT_SANDBOX_USER_IDS", "");
  expect(subscriptionEnvironmentAllowed("SANDBOX", 71)).toBe(false);
});

it("never credits an in-app purchase budget to an internal wallet", () => {
  for (const method of ["apple_or_google_iap", "iap_pending_price", "iap_sandbox"]) {
    expect(cancellationCreditUsd(method, 15, 0.75)).toBe(0);
  }
  expect(cancellationCreditUsd("wallet", 15, 0.75)).toBe(11.25);
  expect(cancellationCreditUsd("wallet", 15, 1.05)).toBe(15);
  expect(cancellationCreditUsd("wallet", 15, -1)).toBe(0);
});

it("keeps test campaigns out of paid inventory and marks unknown gross separately", () => {
  expect(nativeCampaignPayment(true, 14.99)).toMatchObject({ paymentStatus: "sandbox", price: 0, campaignStatus: "completed" });
  expect(nativeCampaignPayment(false, null)).toMatchObject({ paymentMethod: "iap_pending_price", price: 0 });
  expect(nativeCampaignPayment(false, 4.99)).toMatchObject({ paymentStatus: "paid", price: 4.99 });
});

it("requires a trusted sandbox flag and exact store ID in legacy receipts", async () => {
  vi.stubEnv("REVENUECAT_V2_SECRET_API_KEY", "");
  vi.stubEnv("REVENUECAT_SECRET_API_KEY", "test");
  for (const flag of [true, false, undefined, "false"]) {
    vi.stubGlobal("fetch", async () => Response.json({ subscriber: { non_subscriptions: {
      [request.productId]: [{ store_transaction_id: request.transactionId, is_sandbox: flag }],
    } } }));
    const result = await verifyNativeVideoBoostPurchase(request);
    if (typeof flag === "boolean") expect(result).toMatchObject({ ok: true, sandbox: flag, grossUsd: null });
    else expect(result.ok).toBe(false);
  }
});

function stubV2(patch: Record<string, unknown> = {}, sku = request.productId) {
  vi.stubEnv("REVENUECAT_PROJECT_ID", "projUnit");
  vi.stubEnv("REVENUECAT_V2_SECRET_API_KEY", "test");
  const server = vi.fn(async (url: string) => {
    if (url.endsWith("/products/prodUnit")) return Response.json({store_identifier: sku});
    return Response.json({items:[{ customer_id:"71", store_purchase_identifier:"tx/1", product_id:"prodUnit",
      environment:"production", store:"app_store", status:"owned",
      revenue_in_usd:{currency:"USD", gross:4.99}, ...patch }]});
  });
  vi.stubGlobal("fetch", server);
  return server;
}

it("looks up both transaction and SKU and uses the revenue reported by RevenueCat", async () => {
  const server = stubV2();
  expect(await verifyNativeVideoBoostPurchase(request)).toMatchObject({ok:true, grossUsd:4.99, sandbox:false});
  expect(server.mock.calls.map(call => call[0])).toEqual([
    "https://api.revenuecat.com/v2/projects/projUnit/purchases?store_purchase_identifier=tx%2F1",
    "https://api.revenuecat.com/v2/projects/projUnit/products/prodUnit",
  ]);
  stubV2({environment:"sandbox"});
  expect(await verifyNativeVideoBoostPurchase(request)).toMatchObject({ok:true, sandbox:true});
  stubV2({revenue_in_usd:{currency:"EUR",gross:4.49}});
  expect(await verifyNativeVideoBoostPurchase(request)).toMatchObject({ok:true,grossUsd:null});
});

it("rejects wrong buyers, refunds, unknown environment, incorrect store, SKU and mismatched IDs", async () => {
  for (const patch of [{customer_id:"72"},{status:"refunded"},{environment:"unknown"},{store:"stripe"},
    {store_purchase_identifier:"other"},{product_id:"../missing"}]) {
    stubV2(patch);
    expect((await verifyNativeVideoBoostPurchase(request)).ok).toBe(false);
  }
  stubV2({},request.productId.replace("1day","7day"));
  expect((await verifyNativeVideoBoostPurchase(request)).ok).toBe(false);
});

it("returns a retryable error if v2 verification is unavailable", async () => {
  stubV2();
  vi.stubGlobal("fetch", async () => new Response(null,{status:503}));
  expect(await verifyNativeVideoBoostPurchase(request)).toMatchObject({ok:false,reason:"upstream"});
});
