/**
 * Super Admin Control Center — P0 security contract tests.
 * Asserts route source contracts without mutating production data.
 */
process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";

import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import crypto from "node:crypto";

const adminSrc = readFileSync(resolve(__dirname, "../routes/admin.ts"), "utf8");
const opsSrc = readFileSync(resolve(__dirname, "../routes/adminOperations.ts"), "utf8");
const aiSrc = readFileSync(resolve(__dirname, "../routes/adminAiControl.ts"), "utf8");
const kycSrc = readFileSync(resolve(__dirname, "../routes/kyc.ts"), "utf8");
const recoverySrc = readFileSync(resolve(__dirname, "../routes/recovery.ts"), "utf8");

let verifyTotp: (secret: string, code: string, window?: number) => boolean;
let generateTotpSecret: () => string;
let hashRecoveryCode: (code: string) => string;
let hashResetToken: (token: string) => string;
let generateResetToken: () => { raw: string; hash: string; expiresAt: Date };
let transactionLooksLikeStripe: (tx: any) => boolean;

beforeAll(async () => {
  const mfa = await import("../lib/adminMfa");
  const reset = await import("../lib/adminPasswordReset");
  const pay = await import("../lib/adminPaymentVerify");
  verifyTotp = mfa.verifyTotp;
  generateTotpSecret = mfa.generateTotpSecret;
  hashRecoveryCode = mfa.hashRecoveryCode;
  hashResetToken = reset.hashResetToken;
  generateResetToken = reset.generateResetToken;
  transactionLooksLikeStripe = pay.transactionLooksLikeStripe;
});

describe("P0 mark-verified Stripe reconciliation", () => {
  it("requires finance admin and never blindly completes", () => {
    expect(adminSrc).toMatch(/mark-verified[\s\S]*?requireFinanceAdmin/);
    expect(adminSrc).toMatch(/reconcileStripePayment/);
    expect(adminSrc).toMatch(/already_completed|duplicate verification/i);
    expect(adminSrc).toMatch(/evidenceReason/);
    expect(adminSrc).toMatch(/evidence_required/);
  });

  it("detects Stripe-shaped transactions", () => {
    expect(transactionLooksLikeStripe({ paymentMethod: "stripe_card", paymentRef: null })).toBe(true);
    expect(transactionLooksLikeStripe({ paymentMethod: "cash", paymentRef: "pi_123" })).toBe(true);
    expect(transactionLooksLikeStripe({ paymentMethod: "offline_transfer", paymentRef: "BANK-1" })).toBe(false);
  });
});

describe("P0 identity verification", () => {
  it("blocks verify without pending KYC evidence", () => {
    expect(adminSrc).toMatch(/kyc_required/);
    expect(adminSrc).toMatch(/kyc_evidence_missing/);
    expect(adminSrc).toMatch(/kycStatus !== "pending"/);
    expect(adminSrc).not.toMatch(/\/admin\/users\/:id\/verify[\s\S]{0,400}set\(\{\s*isVerified:\s*true\s*\}\)/);
  });

  it("KYC decide sets is_verified", () => {
    expect(kycSrc).toMatch(/is_verified\s*=\s*\$\{decision === "approve"\}/);
    expect(kycSrc).toMatch(/documentsRestricted|kyc_document_access/);
  });
});

describe("P0 password reset", () => {
  it("never returns tempPassword to administrators", () => {
    expect(adminSrc).not.toMatch(/tempPassword/);
    expect(adminSrc).toMatch(/generateResetToken|storeAdminResetToken/);
    expect(adminSrc).toMatch(/tokenInvalidatedAt/);
    expect(adminSrc).toMatch(/password_reset_initiated/);
  });

  it("hashes tokens and supports adminResetToken consume path", () => {
    const { raw, hash } = generateResetToken();
    expect(hashResetToken(raw)).toBe(hash);
    expect(hash).not.toBe(raw);
    expect(recoverySrc).toMatch(/adminResetToken/);
    expect(recoverySrc).toMatch(/consumeAdminResetToken/);
  });
});

describe("P0 safe account deletion", () => {
  it("requires superadmin, confirmation, reason, and soft-delete", () => {
    expect(adminSrc).toMatch(/router\.delete\("\/admin\/users\/:id", requireSuperAdmin/);
    expect(adminSrc).toMatch(/confirmation_required/);
    expect(adminSrc).toMatch(/reason_required/);
    expect(adminSrc).toMatch(/unresolved_orders/);
    expect(adminSrc).toMatch(/soft_delete_anonymize|user_soft_delete/);
    expect(adminSrc).not.toMatch(/router\.delete\("\/admin\/users\/:id"[\s\S]{0,800}db\.delete\(usersTable\)/);
  });
});

describe("P0 admin stats revenue", () => {
  it("filters boost revenue by completed payment status", () => {
    expect(adminSrc).toMatch(/eq\(boostsTable\.paymentStatus,\s*"completed"\)/);
    expect(adminSrc).toMatch(/promotionalRevenue/);
    expect(adminSrc).toMatch(/financeRestricted|canSeeFinance/);
    expect(adminSrc).toMatch(/metricDefinitions/);
  });
});

describe("P0 action-queue pagination", () => {
  it("uses scoped SQL loaders instead of blind 500×4 fetch", () => {
    expect(opsSrc).toMatch(/loadScopedReports|loadScopedListings/);
    expect(opsSrc).not.toMatch(/\.limit\(500\)[\s\S]{0,200}\.limit\(500\)[\s\S]{0,200}\.limit\(500\)[\s\S]{0,200}\.limit\(500\)/);
  });
});

describe("P0 search intelligence errors", () => {
  it("returns non-200 on analytics failure", () => {
    expect(aiSrc).toMatch(/res\.status\(503\)/);
    expect(aiSrc).toMatch(/missing_migration|database_failure/);
    expect(aiSrc).toMatch(/noData/);
  });
});

describe("Admin MFA soft migration", () => {
  it("verifies TOTP codes", () => {
    const secret = generateTotpSecret();
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const cleaned = secret.replace(/=+$/, "").toUpperCase();
    let bits = 0, value = 0;
    const out: number[] = [];
    for (const ch of cleaned) {
      const idx = alphabet.indexOf(ch);
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 255);
        bits -= 8;
      }
    }
    const key = Buffer.from(out);
    const timestep = Math.floor(Date.now() / 1000 / 30);
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(timestep));
    const hmac = crypto.createHmac("sha1", key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const bin =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    const otp = String(bin % 1_000_000).padStart(6, "0");
    expect(verifyTotp(secret, otp)).toBe(true);
    expect(verifyTotp(secret, "000000")).toBe(false);
    expect(hashRecoveryCode("ABCD-1234")).toHaveLength(64);
  });

  it("exposes enroll/confirm routes without locking out unenrolled admins", () => {
    expect(adminSrc).toMatch(/\/admin\/mfa\/enroll/);
    expect(adminSrc).toMatch(/\/admin\/mfa\/confirm/);
    expect(adminSrc).toMatch(/requireAdminMfaIfEnrolled/);
  });
});
