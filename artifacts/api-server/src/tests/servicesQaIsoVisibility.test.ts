import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isQaIsoServicesBusinessName,
  isServicesBusinessPubliclyVisible,
  isServicesDemoSampleBusinessName,
  isServicesPublicFixtureHidden,
} from "../lib/servicesAccess";

describe("Services QA-ISO public visibility", () => {
  it("detects QA-ISO fixture names", () => {
    expect(isQaIsoServicesBusinessName("QA-ISO-12 Plumbing")).toBe(true);
    expect(isQaIsoServicesBusinessName("QA-ISO-99")).toBe(true);
    expect(isQaIsoServicesBusinessName("qa-iso-3 Test")).toBe(true);
    expect(isQaIsoServicesBusinessName("Real Plumbing Co")).toBe(false);
    expect(isQaIsoServicesBusinessName("QAISO-1")).toBe(false);
  });

  it("hides Delmas Plumbing Pro demo sample from public visibility", () => {
    expect(isServicesDemoSampleBusinessName("Delmas Plumbing Pro")).toBe(true);
    expect(isServicesDemoSampleBusinessName("delmas plumbing pro")).toBe(true);
    expect(isServicesPublicFixtureHidden("Delmas Plumbing Pro")).toBe(true);
    expect(
      isServicesBusinessPubliclyVisible({
        name: "Delmas Plumbing Pro",
        status: "approved",
        catalogOnly: false,
      }),
    ).toBe(false);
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

  it("discovery route soft-suspends and filters demo samples", () => {
    const route = readFileSync(resolve(__dirname, "../routes/services.ts"), "utf8");
    expect(route).toContain("purgeServicesDemoSamplesOnce");
    expect(route).toContain("Delmas Plumbing Pro");
    expect(route).toContain("isServicesPublicFixtureHidden");
  });
});
