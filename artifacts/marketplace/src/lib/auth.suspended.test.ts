import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSuspendedAuthError, isUnreachableAuthStatus } from "./auth";

describe("isSuspendedAuthError", () => {
  it("requires an explicit suspend/ban signal", () => {
    assert.equal(
      isSuspendedAuthError(403, { error: "Your account has been suspended" }),
      true,
    );
    assert.equal(isSuspendedAuthError(403, { suspended: true }), true);
    assert.equal(isSuspendedAuthError(403, { error: "Kont ou sispann" }), true);
    assert.equal(
      isSuspendedAuthError(401, { error: "Incorrect password" }),
      false,
    );
  });

  it("does not treat bare Cloudflare-style 403 as suspension", () => {
    assert.equal(isSuspendedAuthError(403, null), false);
    assert.equal(isSuspendedAuthError(403, { error: "Just a moment..." }), false);
    assert.equal(isSuspendedAuthError(403, "<html>challenge</html>"), false);
  });
});

describe("isUnreachableAuthStatus", () => {
  it("flags network and server failures", () => {
    assert.equal(isUnreachableAuthStatus(0), true);
    assert.equal(isUnreachableAuthStatus(undefined), true);
    assert.equal(isUnreachableAuthStatus(502), true);
    assert.equal(isUnreachableAuthStatus(401), false);
    assert.equal(isUnreachableAuthStatus(429), false);
  });
});
