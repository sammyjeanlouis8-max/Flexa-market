import { afterEach, it, expect, vi } from "vitest";
import { verifyNativeVideoBoostPurchase, isVideoDraft, duplicateNativeBoostReceipt } from "../lib/nativeVideoBoostPurchase";

const productId = "com.flexamarket.mobile.boost.video.7day";
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("requires the exact store transaction and product, independent of order", async () => {
  vi.stubEnv("REVENUECAT_SECRET_API_KEY", "test");
  vi.stubGlobal("fetch", async () => Response.json({ subscriber: { non_subscriptions: {
    [productId]: [{ store_transaction_id: "first", is_sandbox: false }, { id: "internal" },
      { store_transaction_id: "refund", is_sandbox: false, refunded_at: "2025-01-01" }, { store_transaction_id: "last" }],
    [productId.replace("7day", "1day")]: [{ store_transaction_id: "other", is_sandbox: false }],
  } } }));
  const verify = (transactionId: string) => verifyNativeVideoBoostPurchase({ userId: 12, productId, transactionId });
  expect(await verify("first")).toMatchObject({ ok: true, transactionId: "first" });
  for (const id of ["", " ", "other", "refund", "internal", "absent"]) expect((await verify(id)).ok).toBe(false);
});
it("requires both draft states, a matching video plan and no payment", () => {
  const draft = { paymentStatus: "draft", campaignStatus: "draft", plan: "7day", videoUrl: "video", adFormat: "video", paymentRef: null };
  expect(isVideoDraft(draft, "7day")).toBe(true);
  for (const change of [{ paymentStatus: "paid" }, { campaignStatus: "active" }, { plan: "1day" },
    { paymentRef: "used" }, { videoUrl: null }, { adFormat: "image" }])
    expect(isVideoDraft({ ...draft, ...change }, "7day")).toBe(false);
});

it("discloses a consumed receipt only to the same authenticated user and plan", () => {
  const used = {id:124,userId:2,plan:"1day",paymentStatus:"sandbox",paymentMethod:"iap_sandbox"};
  const draft = {userId:2,plan:"1day",createdAt:new Date("2026-12-31T16:33:00Z")};
  expect(duplicateNativeBoostReceipt(used,draft)).toMatchObject({code:"STORE_PURCHASE_ALREADY_USED",previousBoostId:124,draftCreatedAt:draft.createdAt.getTime()});
  for (const change of [{userId:3},{plan:"7day"},{paymentStatus:"draft"},{paymentMethod:"wallet"}])
    expect(duplicateNativeBoostReceipt({...used,...change},draft)).not.toHaveProperty("previousBoostId");
});
