import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";

// Exercise the actual message handlers using disposable in-memory navigation and API doubles.
// These are behavior regressions, not a replacement for authenticated device or HTTP QA.
const nativeFile = readFileSync(resolve(__dirname, "../../../mobile/app/beauty/[id].tsx"), "utf8");
const webFile = readFileSync(resolve(__dirname, "../../../marketplace/src/pages/beauty/BusinessDetail.tsx"), "utf8");

function handler(file: string, platform: "native" | "web") {
  const start = file.indexOf("  async function onMessage(");
  const end = file.indexOf(platform === "native" ? "  const tx =" : "  async function onShare(", start);
  if (start < 0 || end <= start) throw new Error("Missing Beauty message handler");
  return file.slice(start, end)
    .replace("serviceId?: number", "serviceId")
    .replaceAll("biz!", "biz")
    .replaceAll(" as any", "")
    .replace("catch (e: any)", "catch (e)")
    .replace('const { saveBeautyNavContext } = await import("@/lib/beautyNavContext");',
      "const { saveBeautyNavContext } = qaNav;");
}

describe.each(["native", "web"] as const)("%s barbershop message flow", (platform) => {
  it.each([
    { serviceId: 5, business: "at_customer", service: "at_business", expected: "at_business", mode: "ok" },
    { serviceId: 5, business: "at_business", service: "at_customer", expected: "at_customer", mode: "gate" },
    { serviceId: undefined, business: "both", service: "at_customer", expected: "both", mode: "ok" },
    { serviceId: 5, business: "at_customer", service: "at_business", expected: "at_business", mode: "guest" },
  ])("handles $mode: business $business / service $service", async ({serviceId, business, service, expected, mode}) => {
    const services = [{id: 5, serviceLocation: service}];
    const row = {id: 2, serviceLocationMode: business, services};
    const requests: Array<Record<string, unknown>> = [];
    const routes: string[] = [];
    const resume: Array<Record<string, unknown>> = [];
    let gate = false;
    let busy: string | null | undefined;
    const startBeautyConversation = async (payload: Record<string, unknown>) => {
      requests.push(payload);
      if (mode === "gate") throw new Error("test IDV response");
      return {id: 19};
    };
    const context = {
      biz: row, row, services, businessId: 2, token: mode === "guest" ? null : "test-only",
      isOwner: false, selectedServiceId: undefined, setSelectedServiceId: () => {},
      hasMarketplaceAuthToken: () => mode !== "guest",
      redirectToMarketplaceLogin: (p: string) => routes.push("login:" + p),
      router: {push: (p: string) => routes.push(p)},
      window: {location: {assign: (p: string) => routes.push(p)}, alert: () => {}},
      qaNav: {saveBeautyNavContext: () => {}}, saveBeautyNavContext: async () => {},
      setBusy: (v: string | null) => {busy = v;}, setError: () => {},
      startBeautyConversation,
      isCustomerIdentityRequiredError: (e: Error) => e.message === "test IDV response",
      isUnauthorizedError: () => false,
      saveHomeServiceResume: (v: Record<string, unknown>) => resume.push(v),
      setShowIdvGate: (v: boolean) => {gate = v;},
      t: (key: string) => key,
    };
    const callArg = serviceId === undefined ? "undefined" : String(serviceId);
    await runInNewContext(handler(platform === "native" ? nativeFile : webFile, platform) + "\n onMessage(" + callArg + ")", context);
    if (mode === "guest") {
      expect(requests).toHaveLength(0);
      expect(routes).toEqual([platform === "native" ? "/auth/login" : "login:/beauty/2"]);
      return;
    }
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({businessId: 2, serviceId, serviceLocation: expected});
    expect(busy).toBeNull();
    if (mode === "gate") {
      expect(gate).toBe(true);
      expect(routes).toEqual([]);
      expect(resume[0]).toMatchObject({businessId: 2, serviceId, serviceLocation: expected});
    } else {
      expect(gate).toBe(false);
      expect(routes).toEqual([platform === "native" ? "/chat/19" : "/messages/19"]);
    }
  });
});

// Clicking Verify must not replace the service-specific resume data saved by onMessage.
it("keeps the selected web service through the Verify identity button", () => {
  const start = webFile.indexOf("onVerify={() => {");
  const end = webFile.indexOf("}}", start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const body = webFile.slice(start + "onVerify={".length, end + 1);
  const resume = {serviceId: 502, businessId: 71};
  let stored = resume;
  let destination = "";
  runInNewContext("(" + body + ")()", {
    biz: {id: 71},
    setShowIdvGate: () => {},
    saveHomeServiceResume: (value: typeof resume) => {stored = value;},
    window: {location: {assign: (url: string) => {destination = url;}}},
  });
  expect(stored).toEqual(resume);
  expect(destination).toBe("/kyc?resume=home-service");
});
