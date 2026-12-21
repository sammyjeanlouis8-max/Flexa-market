import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  automaticApproval,
  validatedAutomation,
  validSignature,
} from "../lib/identityProvider";

describe("provider result controls", () => {
  const good = {
    country: "Haiti",
    authentic: true,
    intact: true,
    live: true,
    faceMatch: true,
    complete: true,
    decision: "approved",
    fraudDetected: false,
    confidence: 0.97,
    expiresAt: "2099-01-01T00:00:00.000Z",
  };
  it("does not trust a provider without live validation", () => {
    expect(validatedAutomation("https://capture.invalid")).toBe(false);
  });
  it("requires validated threshold and all evidence", () => {
    expect(automaticApproval(good, 0.97, "Haiti")).toBe(true);
    for (const field of Object.keys(good))
      expect(
        automaticApproval({ ...good, [field]: undefined }, 0.97, "Haiti"),
      ).toBe(false);
    for (const threshold of [NaN, 0, 1, 2])
      expect(automaticApproval(good, threshold, "Haiti")).toBe(false);
    expect(automaticApproval(good, 0.97, "Canada")).toBe(false);
    expect(
      automaticApproval(
        { ...good, expiresAt: "2000-01-01T00:00:00.000Z" },
        0.97,
        "Haiti",
      ),
    ).toBe(false);
  });
  it("authenticates raw bytes and rejects stale events", () => {
    const raw = Buffer.from("{}"),
      now = String(Math.floor(Date.now() / 1000)),
      secret = "test-only";
    const sign = (t: string) =>
      createHmac("sha256", secret)
        .update(t + ".")
        .update(raw)
        .digest("hex");
    expect(validSignature(raw, now, sign(now), secret)).toBe(true);
    expect(validSignature(Buffer.from("{ }"), now, sign(now), secret)).toBe(
      false,
    );
    expect(validSignature(raw, "1000000000", sign("1000000000"), secret)).toBe(
      false,
    );
  });
});
