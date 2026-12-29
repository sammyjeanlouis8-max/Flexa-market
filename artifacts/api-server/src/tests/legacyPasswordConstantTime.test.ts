import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, randomBytes } from "node:crypto";

let secret: string;
let auth: typeof import("../lib/auth");

beforeEach(async () => {
  secret = randomBytes(32).toString("hex");
  vi.stubEnv("SESSION_SECRET", secret);
  vi.resetModules();
  auth = await import("../lib/auth");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

function legacy(password: string): string {
  return createHash("sha256").update(password + secret).digest("hex");
}

describe("legacy password hash verification", () => {
  it("accepts the existing salted legacy hash", () => {
    expect(auth.verifyPassword("example-password", legacy("example-password"))).toBe(true);
  });

  it("rejects an incorrect password", () => {
    expect(auth.verifyPassword("wrong-password", legacy("example-password"))).toBe(false);
  });

  it("preserves case-sensitive legacy hash matching", () => {
    const password = Array.from({ length: 64 }, (_, i) => `example-password-${i}`)
      .find((candidate) => /[a-f]/.test(legacy(candidate)));
    expect(password).toBeDefined();
    const hash = legacy(password!);
    expect(auth.verifyPassword(password!, hash.toUpperCase())).toBe(false);
    expect(auth.isLegacySha256Hash(hash)).toBe(true);
  });

  it("rejects phone-only and deleted-account sentinels", () => {
    expect(auth.verifyPassword("example-password", "")).toBe(false);
    expect(auth.verifyPassword("example-password", "PHONE_ONLY_NO_PASSWORD")).toBe(false);
    expect(auth.verifyPassword("example-password", "!deleted!account")).toBe(false);
  });

  it("continues to accept bcrypt and reject incorrect bcrypt passwords", () => {
    const hash = auth.hashPassword("example-password");
    expect(auth.isLegacySha256Hash(hash)).toBe(false);
    expect(auth.verifyPassword("example-password", hash)).toBe(true);
    expect(auth.verifyPassword("wrong-password", hash)).toBe(false);
  });
});
