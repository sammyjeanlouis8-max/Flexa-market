import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  SHARED_DEVICE_REVIEW_AT, SHARED_NETWORK_REVIEW_AT, REGISTRATION_ATTEMPTS_PER_HOUR,
  normalizeRegistrationDeviceId, registrationSharingReview, summarizeAccountSharing,
  hasIndependentRiskEvidence, isLegacySharingOnlyFlag,
} from "../lib/accountSharingPolicy";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("shared device / network policy", () => {
  it.each([0, 1, 2, 4])("accepts ordinary device sharing with %i prior accounts", count => {
    expect(registrationSharingReview({ recentDeviceAccounts: count, recentNetworkAccounts: 9 })).toEqual([]);
  });
  it("requests review only for unusually many recent accounts", () => {
    expect(registrationSharingReview({ recentDeviceAccounts: SHARED_DEVICE_REVIEW_AT, recentNetworkAccounts: 0 })).toEqual([
      expect.stringMatching(/device.*review only/),
    ]);
    expect(registrationSharingReview({ recentDeviceAccounts: 0, recentNetworkAccounts: SHARED_NETWORK_REVIEW_AT })).toEqual([
      expect.stringMatching(/network.*review only/),
    ]);
  });
  it("requests human review for a previously banned device, not a ban", () => {
    const reasons = registrationSharingReview({ recentDeviceAccounts: 0, recentNetworkAccounts: 0, linkedBannedDeviceAccountId: 42 });
    expect(reasons).toEqual([expect.stringContaining("human review required, not proof of identity")]);
  });
  it.each([null, undefined, false, 5, {}, "", "UNKNOWN", "undefined", "anonymous", "a".repeat(257)])("ignores invalid device identifiers: %s", value => {
    expect(normalizeRegistrationDeviceId(value)).toBeNull();
  });
  it("normalizes a legitimate installation identifier", () => {
    expect(normalizeRegistrationDeviceId("  device-123456789  ")).toBe("device-123456789");
  });
  const ordinary = { isBanned: false, isTrusted: false, isFlagged: false, linkedByIpCount: 100, linkedByDeviceCount: 10 };
  it("keeps ordinary shared devices and networks informational, regardless of lifetime count", () => {
    expect(summarizeAccountSharing(ordinary)).toMatchObject({ score: 0, level: "low" });
  });
  const legacyReason = "Device reused from account #12 (Family member); IP 192.0.2.1 shares 2 existing account(s): #12, #15";
  it("does not treat legacy sharing-only flags as proof of risk", () => {
    expect(isLegacySharingOnlyFlag(legacyReason)).toBe(true);
    expect(summarizeAccountSharing({ ...ordinary, isFlagged: true, flagReason: legacyReason })).toMatchObject({ score: 0, level: "low" });
  });
  it("recognizes old AI Guardian sharing-only flags, without ignoring independent evidence", () => {
    const reason = "Risk leve (skor 70/100) — 3 lòt kont pataje menm IP; yon lòt kont pataje menm aparèy";
    expect(isLegacySharingOnlyFlag(reason)).toBe(true);
    expect(summarizeAccountSharing({ ...ordinary, isFlagged: true, flagReason: reason })).toMatchObject({ score: 0, level: "low" });
    expect(isLegacySharingOnlyFlag(reason + "; kont deja siyal pou revizyon")).toBe(false);
    expect(isLegacySharingOnlyFlag(reason + "; suspected payment fraud")).toBe(false);
  });
  it("preserves independent flags and does not hide an actual ban", () => {
    expect(isLegacySharingOnlyFlag(legacyReason + "; confirmed scam")).toBe(false);
    expect(summarizeAccountSharing({ ...ordinary, isFlagged: true, flagReason: "confirmed scam" })).toMatchObject({ score: 25, level: "medium" });
    expect(summarizeAccountSharing({ ...ordinary, isFlagged: true, flagReason: legacyReason + "; confirmed scam" })).toMatchObject({ score: 25, level: "medium" });
    expect(summarizeAccountSharing({ ...ordinary, isBanned: true, isTrusted: true })).toMatchObject({ score: 100, level: "high" });
  });
  it("does not start high-risk Guardian review with device or network signals alone", () => {
    expect(hasIndependentRiskEvidence({ score: 100, behaviorScore: 0, paymentScore: 0, contentScore: 0 })).toBe(false);
    expect(hasIndependentRiskEvidence({ score: 60, behaviorScore: 5, paymentScore: 5, contentScore: 5 })).toBe(false);
    expect(hasIndependentRiskEvidence({ score: 59, behaviorScore: 20, paymentScore: 20, contentScore: 0 })).toBe(false);
  });
  it("continues human review of substantial behavioral, payment or content risk", () => {
    expect(hasIndependentRiskEvidence({ score: 60, behaviorScore: 20, paymentScore: 0, contentScore: 0 })).toBe(true);
    expect(hasIndependentRiskEvidence({ score: 80, behaviorScore: 5, paymentScore: 15, contentScore: 10 })).toBe(true);
  });
  it("wires registration to review-only sharing policy without removing genuine account restrictions", () => {
    const auth = source("../routes/auth.ts");
    const sharedBlock = auth.slice(auth.indexOf("// ── Shared-device"), auth.indexOf("const passwordHash = hashPassword", auth.indexOf("// ── Shared-device")));
    expect(sharedBlock).toContain("registrationSharingReview({");
    expect(sharedBlock).not.toMatch(/res\.status\((?:403|429)\)|isBanned:\s*true|isRestricted:\s*true/);
    expect(auth).toContain("if (user.isBanned)");
    expect(auth).toContain("An account with this phone number already exists.");
    expect(auth).toContain("const loginDeviceId = normalizeRegistrationDeviceId(req.body.deviceId)");
  });
  it("retains a temporary registration limit separate from setup", () => {
    const index = source("../routes/index.ts");
    expect(REGISTRATION_ATTEMPTS_PER_HOUR).toBe(10);
    const registration = source("../lib/registrationRateLimit.ts");
    expect(registration).toContain("max: REGISTRATION_ATTEMPTS_PER_HOUR");
    expect(registration).toContain("REGISTRATION_RATE_LIMITED");
    expect(index).toContain('router.post("/auth/register", ...registrationLimiters)');
    expect(index).toContain('router.use("/auth/setup", setupLimiter)');
  });
  it("does not add device risk for normal fingerprint reuse and avoids forced medium risk", () => {
    const route = source("../routes/fraud.ts");
    const engine = source("../lib/fraudEngine.ts");
    for (const code of [route, engine]) {
      expect(code).toContain('"device_reuse", "low", 0');
    }
    expect(route).toContain('newScore >= RISK_THRESHOLDS.MEDIUM ? "medium" : "low"');
    expect(source("../lib/ai-guardian.ts")).toContain("hasIndependentRiskEvidence(risk)");
    expect(source("../routes/admin.ts")).toContain("return summarizeAccountSharing(");
  });
});
