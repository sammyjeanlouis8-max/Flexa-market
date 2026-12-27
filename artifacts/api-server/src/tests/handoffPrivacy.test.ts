import { describe, expect, it, vi, afterEach } from "vitest";
import { deliveryWindow, encryptGateCode, decryptGateCode, gateKey, mayReadGateCode } from "../lib/handoffPrivacy";
import { handoffLocalTime } from "../../../../lib/marketplace-policy/handoff-window";

const key = Buffer.alloc(32, 42);
afterEach(() => vi.unstubAllEnvs());
describe("handoff gate privacy", () => {
  it("requires a dedicated strong key, no default", () => {
    vi.stubEnv("MARKET_HANDOFF_GATE_KEY", ""); expect(gateKey()).toBeNull();
    vi.stubEnv("MARKET_HANDOFF_GATE_KEY", "short"); expect(gateKey()).toBeNull();
    vi.stubEnv("MARKET_HANDOFF_GATE_KEY", key.toString("hex")); expect(gateKey()).toEqual(key);
  });
  it("uses random authenticated encryption bound to one order; rejects wrong key/order/tampering", () => {
    const encrypted = encryptGateCode("A-1234", 7, key);
    expect(encrypted).not.toContain("A-1234");
    expect(encrypted).not.toBe(encryptGateCode("A-1234", 7, key));
    expect(decryptGateCode(encrypted, 7, key)).toBe("A-1234");
    expect(decryptGateCode(encrypted, 8, key)).toBeUndefined();
    expect(decryptGateCode(encrypted, 7, Buffer.alloc(32, 23))).toBeUndefined();
    const tampered = Buffer.from(encrypted, "base64url"); tampered[12] ^= 1;
    expect(decryptGateCode(tampered.toString("base64url"), 7, key)).toBeUndefined();
  });
  it.each(["ready", "accepted", "preparing", "enroute", "arrived", "delivered"])("seller stage %s", stage => {
    expect(mayReadGateCode({ buyer:false, seller:true, active:true, stage, delivered:false, claim:false })).toBe(["enroute","arrived"].includes(stage));
  });
  it.each([{ active:false }, { delivered:true }, { claim:true }, { stage:"delivered" }])("denies both authorized participants when %j", denied => {
    expect(mayReadGateCode({ buyer:true, seller:false, active:true, stage:"enroute", delivered:false, claim:false, ...denied })).toBe(false);
    expect(mayReadGateCode({ buyer:false, seller:true, active:true, stage:"enroute", delivered:false, claim:false, ...denied })).toBe(false);
  });
  it("never gives admin/other user gate code", () => {
    expect(mayReadGateCode({ buyer:false, seller:false, active:true, stage:"enroute", delivered:false, claim:false })).toBe(false);
  });
  it("permits buyer before departure", () => {
    expect(mayReadGateCode({ buyer:true, seller:false, active:true, stage:"ready", delivered:false, claim:false })).toBe(true);
  });
});
describe("seller ETA validation", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  it("accepts future UTC window", () => expect(deliveryWindow("2026-12-27T14:00:00Z","2026-12-27T16:00:00Z",now)).not.toBeNull());
  it.each([["bad","bad"], ["2026-12-27T11:00:00Z","2026-12-27T16:00:00Z"], ["2026-12-27T16:00:00Z","2026-12-27T14:00:00Z"], ["2026-12-27T14:00:00Z","2026-12-29T14:00:00Z"], ["2027-03-01T14:00:00Z","2027-03-01T16:00:00Z"]])("rejects invalid window %s %s", (start,end) => expect(deliveryWindow(start,end,now)).toBeNull());
  it("rejects impossible local dates and preserves local wall time", () => {
    expect(handoffLocalTime("2026-02-30 08:00")).toBeNull();
    expect(handoffLocalTime("2026-12-27 26:00")).toBeNull();
    const date = new Date(handoffLocalTime("2026-12-27 08:30")!);
    expect(date.getHours()).toBe(8); expect(date.getMinutes()).toBe(30);
  });
});
