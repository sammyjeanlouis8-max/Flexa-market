import { describe, expect, it } from "vitest";
import {
  isQaIsoServicesBusinessName,
  isServicesBusinessPubliclyVisible,
} from "../lib/servicesAccess";

describe("Services QA-ISO public visibility", () => {
  it("detects QA-ISO fixture names", () => {
    expect(isQaIsoServicesBusinessName("QA-ISO-12 Plumbing")).toBe(true);
    expect(isQaIsoServicesBusinessName("QA-ISO-99")).toBe(true);
    expect(isQaIsoServicesBusinessName("qa-iso-3 Test")).toBe(true);
    expect(isQaIsoServicesBusinessName("Real Plumbing Co")).toBe(false);
    expect(isQaIsoServicesBusinessName("QAISO-1")).toBe(false);
  });

  it("hides QA-ISO businesses from public visibility even when approved", () => {
    expect(
      isServicesBusinessPubliclyVisible({
        name: "QA-ISO-7 Seed Shop",
        status: "approved",
        catalogOnly: false,
      }),
    ).toBe(false);
  });

  it("keeps approved non-QA businesses visible", () => {
    expect(
      isServicesBusinessPubliclyVisible({
        name: "Port-au-Prince Electric",
        status: "approved",
        catalogOnly: false,
      }),
    ).toBe(true);
  });
});
