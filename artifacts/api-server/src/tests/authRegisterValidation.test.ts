import { describe, expect, it, vi } from "vitest";
import { resolveRegistrationPromoCode } from "../lib/registrationPromoCode";
import { readFileSync } from "node:fs";
import { RegisterBody } from "@workspace/api-zod";
import {
  MIN_PASSWORD_LENGTH,
  formatRegisterValidationError,
} from "../lib/auth";

describe("auth register password policy", () => {
  it("exports the shared 8-character minimum", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
  });

  it("rejects passwords shorter than 8 characters with a clear Zod message", () => {
    const parsed = RegisterBody.safeParse({
      name: "Test User",
      email: "test@example.com",
      password: "abcdef",
      country: "Haiti",
      eulaAccepted: true,
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const issue = parsed.error.issues[0];
    expect(issue.path[0]).toBe("password");
    expect(issue.message).toMatch(/at least 8 characters/i);
    const formatted = formatRegisterValidationError(issue);
    expect(formatted.field).toBe("password");
    expect(formatted.error).toMatch(/at least 8 characters/i);
  });

  it("keeps a generic label only when Zod has no useful message", () => {
    expect(
      formatRegisterValidationError({
        message: "Required",
        path: ["email"],
      }),
    ).toEqual({
      error: "Email is required or invalid",
      field: "email",
    });
  });

  it("handles Zod 4 PropertyKey paths without leaking symbol fields", () => {
    expect(formatRegisterValidationError({ message: "Required", path: [Symbol("internal")] }))
      .toEqual({ error: "Required", field: undefined });
    expect(formatRegisterValidationError({ message: "Required", path: [0] }))
      .toEqual({ error: "0 is required or invalid", field: "0" });
  });

  it("accepts an 8+ character password when other required fields are valid", () => {
    const parsed = RegisterBody.safeParse({
      name: "Test User",
      email: "test@example.com",
      password: "abcdefgh",
      country: "Haiti",
      eulaAccepted: true,
    });
    expect(parsed.success).toBe(true);
  });
});

describe("optional registration promo code", () => {
  it.each([null, undefined, "", "   "])("does not look up blank code %s", async (code) => {
    const lookup = vi.fn();
    await expect(resolveRegistrationPromoCode(code, lookup)).resolves.toEqual({ promoCodeStatus: "not_provided", referredByUserId: null });
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each(["X", "BAD-123", "FXAB1234567890123", "!!!", "BAD CODE"])("ignores malformed code %s without a database lookup", async (code) => {
    const lookup = vi.fn();
    await expect(resolveRegistrationPromoCode(code, lookup)).resolves.toEqual({ promoCodeStatus: "invalid", referredByUserId: null });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("ignores an unknown code", async () => {
    const lookup = vi.fn().mockResolvedValue(undefined);
    await expect(resolveRegistrationPromoCode("Fake1234", lookup)).resolves.toEqual({ promoCodeStatus: "invalid", referredByUserId: null });
    expect(lookup).toHaveBeenCalledWith("FAKE1234");
  });

  it("never credits a banned inviter", async () => {
    const lookup = vi.fn().mockResolvedValue({ id: 17, isBanned: true });
    await expect(resolveRegistrationPromoCode("SOME123", lookup)).resolves.toEqual({ promoCodeStatus: "invalid", referredByUserId: null });
  });

  it.each([" samuel37 ", "fxab2345"])("retains valid code %s and normalizes only case and surrounding spaces", async (code) => {
    const lookup = vi.fn().mockResolvedValue({ id: 17, isBanned: false });
    await expect(resolveRegistrationPromoCode(code, lookup)).resolves.toEqual({ promoCodeStatus: "applied", referredByUserId: 17 });
    expect(lookup).toHaveBeenCalledWith(code.trim().toUpperCase());
  });

  it("does not silently treat an infrastructure error as an invalid code", async () => {
    await expect(resolveRegistrationPromoCode("FXAB2345", vi.fn().mockRejectedValue(new Error("database unavailable")))).rejects.toThrow("database unavailable");
  });

  it("continues into user creation and only awards referral credit when the resolver yields a verified inviter", () => {
    const auth = readFileSync(new URL("../routes/auth.ts", import.meta.url), "utf8");
    const route = auth.slice(auth.indexOf('router.post("/auth/register"'), auth.indexOf('router.post("/auth/login"'));
    expect(route).toContain("const { promoCodeStatus, referredByUserId } = await resolveRegistrationPromoCode");
    const promo = route.slice(route.indexOf("// ── Promo code / referral lookup"), route.indexOf("// ── Generate unique referral code"));
    expect(promo).not.toContain("res.status");
    expect(route).toContain("referredByUserId,");
    expect(route).toContain("if (referredByUserId && referredByUserId !== user.id)");
    expect(route).toContain("referralCode, promoCodeStatus");
    expect(route).toContain("registrationSharingReview(");
  });
});
