import { describe, expect, it } from "vitest";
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
