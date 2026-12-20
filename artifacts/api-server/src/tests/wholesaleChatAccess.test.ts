import { describe, expect, it, vi } from "vitest";
import { wholesaleChatDenial, wholesaleChatScope } from "../lib/wholesaleChatAccess";

vi.mock("@workspace/db", () => ({}));
vi.mock("../lib/auth", () => ({}));

type Viewer = Parameters<typeof wholesaleChatScope>[0];
const admin = { country: "USA", role: "admin", adminScopeCountry: "Haiti" } as Viewer;
const product = { sellerId: 7, country: "HT", status: "active", reviewStatus: "approved" };
const warehouse = { sellerId: 7, country: "Haiti", isActive: true, verificationStatus: "verified" };
const listing = { product, warehouse };

describe("wholesale chat and buyer inbox", () => {
  it("uses the admin catalog even when the profile country differs or is missing", () => {
    expect(wholesaleChatScope(admin)).toMatchObject({ role: "admin", countries: [expect.any(String)] });
    expect(wholesaleChatDenial(admin, listing)).toBeNull();
    expect(wholesaleChatDenial({ ...admin, country: null }, listing)).toBeNull();
    expect(wholesaleChatDenial({ ...admin, role: "user", isAdmin: true }, listing)).toBeNull();
  });

  it("rejects out-of-scope products even in the profile country", () => {
    expect(wholesaleChatDenial({ ...admin, country: "HT", adminScopeCountry: "Canada" }, listing)?.status).toBe(403);
  });

  it("retains buyer restrictions for ordinary, suspended and moderator accounts", () => {
    for (const user of [
      { ...admin, role: "user" },
      { ...admin, role: "moderator", isAdmin: true },
      { ...admin, isAdminSuspended: true },
    ]) {
      expect(wholesaleChatScope(user).role).toBe("buyer");
      expect(wholesaleChatDenial(user, listing)?.status).toBe(400);
      expect(wholesaleChatDenial({ ...user, country: "Haiti" }, listing)).toBeNull();
    }
  });

  it("requires a published product and its active verified depot for admins", () => {
    for (const change of [{ isActive: false }, { verificationStatus: "pending" }, { sellerId: 8 }, { country: "Canada" }]) {
      expect(wholesaleChatDenial(admin, { product, warehouse: { ...warehouse, ...change } })?.status).toBe(400);
    }
    expect(wholesaleChatDenial(admin, { product: { ...product, status: "draft" }, warehouse })?.status).toBe(404);
  });

  it("preserves global superadmin access", () => {
    expect(wholesaleChatDenial({ ...admin, role: "superadmin" }, listing)).toBeNull();
  });
});
