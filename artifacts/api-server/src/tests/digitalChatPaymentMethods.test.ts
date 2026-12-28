import { describe, expect, it } from "vitest";
import { digitalChatPaymentMethods, parseDigitalChatPaymentMethod } from "../lib/digitalChatPaymentMethods";

describe("Digital Services payment country/platform contract", () => {
  const haiti = {clientCountry:"Haïti",providerCountry:"HT",currency:"USD"};
  it("offers both methods only for Haiti-to-Haiti USD web checkout", () => {
    expect(digitalChatPaymentMethods(haiti)).toEqual(["stripe","fm_card"]);
    for (const c of ["US","Dominican Republic",null,""]) {
      expect(digitalChatPaymentMethods({...haiti,clientCountry:c})).toEqual(["stripe"]);
      expect(digitalChatPaymentMethods({...haiti,providerCountry:c})).toEqual(["stripe"]);
    }
    expect(digitalChatPaymentMethods({...haiti,currency:"DOP"})).toEqual(["stripe"]);
  });
  it("recognizes native apps and Android WebViews without blocking Safari/Chrome web", () => {
    for (const userAgent of ["FlexaMarketAndroid/1.0.1","FlexaMarketiOS/1.0.1","Mozilla/5.0 (Linux; Android 14; wv)","iPhone ReactNative"]) {
      expect(digitalChatPaymentMethods({...haiti,userAgent})).toEqual(["stripe"]);
    }
    for (const userAgent of ["Mozilla/5.0 Android Chrome/130","Mozilla/5.0 iPhone Safari/605.1"]) {
      expect(digitalChatPaymentMethods({...haiti,userAgent})).toEqual(["stripe","fm_card"]);
    }
  });
  it("rejects arbitrary methods and preserves legacy Stripe requests", () => {
    expect(parseDigitalChatPaymentMethod(undefined)).toBe("stripe");
    expect(parseDigitalChatPaymentMethod("fm_card")).toBe("fm_card");
    expect(parseDigitalChatPaymentMethod("wallet")).toBeNull();
    expect(parseDigitalChatPaymentMethod("unknown")).toBeNull();
  });
});
