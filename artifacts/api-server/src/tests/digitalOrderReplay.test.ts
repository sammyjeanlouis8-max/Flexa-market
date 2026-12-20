import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DIGITAL_KEYLESS_RETRY_SECONDS, digitalOrderReplayMode } from "../lib/digitalBilling";

const routes = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../routes/digitalServices.ts"),
  "utf8",
);

describe("digital order replay", () => {
  it("replays a keyed retry only by that key", () => {
    expect(digitalOrderReplayMode("order-key-1", null)).toEqual({
      matchRequestKey: true,
      matchOffer: false,
      matchRecentKeylessPackage: false,
    });
  });

  it("keeps one order per accepted offer", () => {
    expect(digitalOrderReplayMode("order-key-2", 44)).toEqual({
      matchRequestKey: true,
      matchOffer: true,
      matchRecentKeylessPackage: false,
    });
  });

  it("uses a short keyless window only when the client sent no key", () => {
    expect(DIGITAL_KEYLESS_RETRY_SECONDS).toBe(10);
    expect(digitalOrderReplayMode(null, null)).toEqual({
      matchRequestKey: false,
      matchOffer: false,
      matchRecentKeylessPackage: true,
    });
  });

  it("does not collapse a new keyed order into a 60-second package match", () => {
    expect(routes).toContain("digitalOrderReplayMode(key, offerId)");
    expect(routes).toContain("DIGITAL_KEYLESS_RETRY_SECONDS");
    expect(routes).not.toContain("INTERVAL '60 seconds'");
    expect(routes).toContain("buyer?.preferredLanguage");
  });
});
