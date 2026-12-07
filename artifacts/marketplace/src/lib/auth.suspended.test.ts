import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  authFailureMessageKey,
  classifyAuthFailure,
  isSuspendedAuthError,
  isUnreachableAuthStatus,
  shouldRetryAuthStatus,
} from "./auth";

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

describe("classifyAuthFailure", () => {
  it("separates network, server, rate limit, and credentials", () => {
    assert.equal(classifyAuthFailure(0, null), "network");
    assert.equal(classifyAuthFailure(undefined, null), "network");
    assert.equal(classifyAuthFailure(503, { error: "upstream" }), "server");
    assert.equal(classifyAuthFailure(429, { error: "Too many requests" }), "rate_limit");
    assert.equal(
      classifyAuthFailure(401, { error: "Incorrect password", field: "password" }),
      "credentials",
    );
    assert.equal(
      classifyAuthFailure(403, { error: "Your account has been suspended" }),
      "suspended",
    );
    assert.equal(classifyAuthFailure(428, { code: "eula_acceptance_required" }), "eula");
  });

  it("maps kinds to safe i18n keys (no secrets)", () => {
    assert.equal(authFailureMessageKey("network"), "auth.networkError");
    assert.equal(authFailureMessageKey("server"), "auth.serverUnavailable");
    assert.equal(authFailureMessageKey("rate_limit"), "auth.rateLimited");
  });
});

describe("shouldRetryAuthStatus", () => {
  it("retries only unreachable statuses", () => {
    assert.equal(shouldRetryAuthStatus(0), true);
    assert.equal(shouldRetryAuthStatus(502), true);
    assert.equal(shouldRetryAuthStatus(401), false);
    assert.equal(shouldRetryAuthStatus(429), false);
  });
});
