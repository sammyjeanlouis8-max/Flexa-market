import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_PIN_MAX_ATTEMPTS,
  evaluatePinGate,
  freshPinSecurityFields,
  genDeliveryCode,
  generateTrackingNumber,
  nextFailedPinState,
  resolvePinMaxAttempts,
} from "../lib/deliverySecurity";

const routesRoot = join(process.cwd(), "src/routes");
const deliverySrc = readFileSync(join(routesRoot, "delivery.ts"), "utf8");

describe("deliverySecurity helpers", () => {
  it("generates cryptographically secure 6-digit codes in range", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const code = genDeliveryCode();
      expect(code).toMatch(/^\d{6}$/);
      const n = Number(code);
      expect(n).toBeGreaterThanOrEqual(100000);
      expect(n).toBeLessThanOrEqual(999999);
      codes.add(code);
    }
    // Extremely unlikely all 40 collide with a CSPRNG
    expect(codes.size).toBeGreaterThan(1);
  });

  it("generates FM tracking numbers without ambiguous characters", () => {
    const tn = generateTrackingNumber();
    expect(tn).toMatch(/^FM-[A-Z2-9]{9}$/);
    expect(tn).not.toMatch(/[01IO]/);
  });

  it("locks out after max failed PIN attempts", () => {
    const now = new Date("2026-06-01T12:00:00Z");
    let attempts = 0;
    let lockedUntil: Date | null = null;
    for (let i = 0; i < DEFAULT_PIN_MAX_ATTEMPTS; i++) {
      const next = nextFailedPinState(attempts, now);
      attempts = next.pinAttemptCount;
      lockedUntil = next.pinLockedUntil;
    }
    expect(attempts).toBe(DEFAULT_PIN_MAX_ATTEMPTS);
    expect(lockedUntil).not.toBeNull();

    const gate = evaluatePinGate(
      { attemptCount: attempts, lockedUntil, expiresAt: null },
      now,
    );
    expect(gate.ok).toBe(false);
    if (!gate.ok) expect(gate.status).toBe(423);
  });

  it("rejects expired PINs", () => {
    const gate = evaluatePinGate({
      attemptCount: 0,
      lockedUntil: null,
      expiresAt: new Date("2020-01-01T00:00:00Z"),
    });
    expect(gate.ok).toBe(false);
    if (!gate.ok) expect(gate.status).toBe(410);
  });

  it("fresh PIN fields reset attempts and set expiry", () => {
    const now = new Date();
    const fields = freshPinSecurityFields(now);
    expect(fields.pinAttemptCount).toBe(0);
    expect(fields.pinLockedUntil).toBeNull();
    expect(fields.verificationCodeExpiresAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it("honors DELIVERY_PIN_MAX_ATTEMPTS env override within bounds", () => {
    expect(resolvePinMaxAttempts({ DELIVERY_PIN_MAX_ATTEMPTS: "7" } as NodeJS.ProcessEnv)).toBe(7);
    expect(resolvePinMaxAttempts({ DELIVERY_PIN_MAX_ATTEMPTS: "999" } as NodeJS.ProcessEnv)).toBe(
      DEFAULT_PIN_MAX_ATTEMPTS,
    );
  });
});

describe("delivery route PIN / acceptance security contracts", () => {
  it("does not use Math.random for delivery or return confirmation codes", () => {
    expect(deliverySrc).not.toMatch(/Math\.floor\(100000\s*\+\s*Math\.random/);
    expect(deliverySrc).toContain("genDeliveryCode");
    expect(deliverySrc).toContain("from \"../lib/deliverySecurity\"");
  });

  it("registers request-changes admin route exactly once", () => {
    const matches = deliverySrc.match(
      /router\.patch\(\s*"\/admin\/delivery\/applications\/:id\/request-changes"/g,
    );
    expect(matches?.length).toBe(1);
    expect(deliverySrc).toContain("changesRequestedReason: changesRequestedReason ?? null");
    expect(deliverySrc).toContain('actionType: "driver_request_changes"');
  });

  it("never sends rotated buyer PIN to the driver on reschedule", () => {
    const reschedule = deliverySrc.slice(
      deliverySrc.indexOf('router.post("/delivery/:id/reschedule"'),
      deliverySrc.indexOf('router.post("/delivery/:id/driver-return"'),
    );
    expect(reschedule).toContain("genCode()");
    expect(reschedule).toContain("freshPinSecurityFields");
    expect(reschedule).not.toMatch(/driverUserId[\s\S]{0,400}Nouvo kòd/);
    expect(reschedule).not.toMatch(/sendSms\(\s*\n?\s*driver\.phone[\s\S]{0,120}newCode/);
    expect(reschedule).toContain("Mande achtè a kòd sekrè");
  });

  it("uses atomic conditional claim on delivery accept", () => {
    const accept = deliverySrc.slice(
      deliverySrc.indexOf('router.post("/delivery/:id/accept"'),
      deliverySrc.indexOf('router.get("/delivery/seller-self"'),
    );
    expect(accept).toContain('eq(deliveriesTable.status, "waiting")');
    expect(accept).toContain('eq(driversTable.status, "active")');
    expect(accept).toContain("!driver.isOnline");
    expect(accept).toContain("freshPinSecurityFields");
  });

  it("consumes buyer PIN atomically with attempt limits on verify-code", () => {
    const verify = deliverySrc.slice(
      deliverySrc.indexOf('router.post("/delivery/:id/verify-code"'),
      deliverySrc.indexOf('router.post("/delivery/:id/report-buyer-absent"'),
    );
    expect(verify).toContain("evaluatePinGate");
    expect(verify).toContain("nextFailedPinState");
    expect(verify).toContain('eq(deliveriesTable.status, "arrived")');
    expect(verify).toContain("eq(deliveriesTable.verificationCode, String(code))");
    expect(verify).toContain("isNull(deliveriesTable.codeVerifiedAt)");
    expect(verify).toContain("verificationCode: null");
  });

  it("scopes return codes to sellers on tracking and strips them from driver lists", () => {
    expect(deliverySrc).toContain(
      "returnCode: userId === delivery.sellerId ? delivery.returnCode : undefined",
    );
    expect(deliverySrc).toContain(
      "Never select returnCode for driver list — seller provides it verbally.",
    );
  });

  it("does not log confirmation codes", () => {
    expect(deliverySrc).not.toMatch(/req\.log\.info\(\{[^}]*newCode/);
    expect(deliverySrc).not.toMatch(/req\.log\.info\(\{[^}]*returnCode/);
    expect(deliverySrc).not.toMatch(/req\.log\.info\(\{[^}]*verificationCode/);
  });
});
