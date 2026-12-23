const assert = require("node:assert/strict");
const test = require("node:test");
const read = file => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", file), "utf8");

test("missing status cannot be treated as a pending submission", async () => {
  const { controlIdentity } = await import("../lib/controlIdentity.ts");
  assert.equal(controlIdentity({}), "unknown");
  assert.equal(controlIdentity({ kycStatus: "pending" }), "unknown");
  assert.equal(controlIdentity({ kycStatus: "pending", hasIdentityEvidence: false }), "incomplete");
  assert.equal(controlIdentity({ kycStatus: "pending", hasIdentityEvidence: true }), "pending");
  assert.equal(controlIdentity({ kycStatus: "not_submitted" }), "missing");
  assert.equal(controlIdentity({ kycStatus: "rejected" }), "rejected");
  assert.equal(controlIdentity({ kycStatus: "approved" }), "approved");
  assert.equal(controlIdentity({ isVerified: true }), "approved");
});

test("only active admin roles are offered listing decisions", async () => {
  const { hasMinRole, isAdminAccessSuspended } = await import("../lib/adminAccess.ts");
  const screen = read("components/admin/ListingDecisions.tsx");
  assert.match(screen, /!hasMinRole\(user, "admin"\) \|\| isAdminAccessSuspended\(user\)/);
  for (const role of ["support", "moderator", "user"]) assert.equal(hasMinRole({ role }, "admin"), false);
  for (const role of ["admin", "super_admin"]) assert.equal(hasMinRole({ role }, "admin"), true);
  assert.equal(isAdminAccessSuspended({ role: "admin", isAdminSuspended: true }), true);
  assert.match(screen, /method: "DELETE"/);
  assert.match(screen, /\/admin\/moderation\/.*\/reject/);
  assert.match(screen, /style: "cancel"/);
  for (const file of ["components/listing/PremiumListingDetail.tsx","components/admin/AdminActionList.tsx"])
    assert.match(read(file), /<ListingDecisions/);
});

test("Control separates account and identity state and removes duplicate role captions", async () => {
  const { controlCopy } = await import("../locales/controlCopy.ts");
  for (const lang of ["en","ht","fr","es"]) {
    const copy = controlCopy(lang);
    assert.notEqual(copy.reject, copy.del);
    for (const key of Object.keys(controlCopy("en"))) assert.ok(copy[key]?.trim(), key);
  }
  assert.equal(controlCopy("ht").overview, "Apèsi jeneral");
  assert.doesNotMatch(read("components/admin/CommandCenterDashboard.tsx"), /full access|rolePill/);
  const list = read("components/admin/AdminActionList.tsx");
  assert.match(list, /getCanonicalRole\(u\) !== "superadmin"/);
  assert.match(list, /labels\[controlIdentity\(u\)\]/);
  assert.doesNotMatch(list, /u\.isVerified \? "Unverify" : "Verify"/);
});
