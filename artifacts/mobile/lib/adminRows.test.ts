import assert from "node:assert/strict";
import { test } from "node:test";
import { reasonReady } from "./adminReason.ts";
import {
  applicantName, applicationCanBeDecided, applicationDocuments, boostCanBeDecided, boostStatus,
  canBeDecided, cappedCount, subscriptionRow,
} from "./adminRows.ts";

test("subscription rows keep the user id and name needed to revoke", () => {
  const row = subscriptionRow({ sub: { id: 9, userId: 4, plan: "pro", status: "active", expiresAt: "2027-01-01" }, user: { id: 4, name: "Ana", email: "a@b.c" } });
  assert.deepEqual([row.id, row.userId, row.userName, row.email, row.status], [9, 4, "Ana", "a@b.c", "active"]);
});
test("a boost is decided from paymentStatus, only while pending_review", () => {
  assert.equal(boostStatus({ paymentStatus: "paid" }), "paid");
  assert.equal(boostCanBeDecided({ paymentStatus: "pending_review" }), true);
  for (const paymentStatus of ["pending", "paid", "rejected"]) assert.equal(boostCanBeDecided({ paymentStatus }), false);
});
test("reports, appeals and applications are decided once", () => {
  assert.equal(canBeDecided({ status: "pending" }), true);
  for (const status of ["resolved", "dismissed", "reviewing", "decided"]) assert.equal(canBeDecided({ status }), false);
  assert.equal(applicationCanBeDecided({ status: "pending" }), true);
  for (const status of [undefined, "", "draft", "approved", "rejected", "unknown"]) {
    assert.equal(applicationCanBeDecided({ status }), false);
    assert.equal(canBeDecided({ status }), false);
  }
});
test("driver applications show the real name and each document once", () => {
  const app = { id: 3, firstName: "Jean", lastName: "Louis", photoNationalId: "/a", photoIdSelfie: "/b", photoLicenseFront: "/c", photoFront: "" };
  assert.equal(applicantName(app), "Jean Louis");
  assert.equal(applicantName({ id: 3 }), "#3");
  assert.deepEqual(applicationDocuments(app).map((d) => d.url), ["/a", "/b", "/c"]);
  const legacy = { ...app, photoIdSelfie: "/a", photoVehicleBack: "/d" };
  assert.deepEqual(applicationDocuments(legacy).map((d) => d.url), ["/a", "/c", "/d"]);
});
test("a capped list is shown as at least the limit", () => {
  assert.equal(cappedCount(42, 100), "42");
  assert.equal(cappedCount(100, 100), "100+");
});
test("a reason needs real text", () => {
  assert.equal(reasonReady("     "), false);
  assert.equal(reasonReady("Pri a pa klè"), true);
  assert.equal(reasonReady("x".repeat(451)), false);
});
