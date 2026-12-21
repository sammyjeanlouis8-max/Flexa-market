import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openMfaSecret, sealMfaSecret } from "../lib/adminMfaKeys";

const secret = "A".repeat(32);
const keys = {
  one: randomBytes(32).toString("base64"),
  two: randomBytes(32).toString("base64"),
};
afterEach(() => vi.unstubAllEnvs());
describe("admin enrollment protection", () => {
  it("uses randomized authenticated ciphertext bound to the account and key version", () => {
    vi.stubEnv("ADMIN_MFA_KEYS_JSON", JSON.stringify(keys));
    vi.stubEnv("ADMIN_MFA_ACTIVE_KEY_ID", "one");
    const ciphertext = sealMfaSecret(44, secret);
    expect(ciphertext).not.toContain(secret);
    expect(sealMfaSecret(44, secret)).not.toBe(ciphertext);
    expect(() => openMfaSecret(45, ciphertext)).toThrow();
    expect(() =>
      openMfaSecret(44, ciphertext.replace(".one.", ".two.")),
    ).toThrow();
    expect(() => openMfaSecret(44, secret)).toThrow();
    vi.stubEnv("ADMIN_MFA_ACTIVE_KEY_ID", "two");
    expect(openMfaSecret(44, ciphertext)).toBe(secret);
    vi.stubEnv("ADMIN_MFA_KEYS_JSON", JSON.stringify({ two: keys.two }));
    expect(() => openMfaSecret(44, ciphertext)).toThrow();
  });
  it("rejects missing and malformed configuration without echoing it", () => {
    vi.stubEnv("ADMIN_MFA_ACTIVE_KEY_ID", "one");
    for (const value of ["", "{bad-key", JSON.stringify({ one: "invalid" })]) {
      vi.stubEnv("ADMIN_MFA_KEYS_JSON", value);
      expect(() => sealMfaSecret(44, secret)).toThrow(/MFA key/);
    }
  });
});
