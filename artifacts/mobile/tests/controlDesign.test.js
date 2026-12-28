const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const path = require("node:path");

function load(name, file = path.join(__dirname, "../lib", name + ".ts")) {
  const exports = {};
  const js = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Function("exports", "require", js)(exports, (dep) => load(dep.split("/").pop()));
  return exports;
}
const { MORE_MODULES, COMMAND_MODULES, BOTTOM_TABS, adminPathAllowed, moduleVisible } = load("adminModules");
const { ADMIN_MODULE_GROUPS } = load("adminTheme");
const { readHistory, filterModules, payoutSubtotal, amountText } = load("controlDesign");
const member = ["support", "live-support", "access"];
const moderator = [
  ...member,
  "listings",
  "beauty",
  "autoparts",
  "operations",
  "search",
  "mfa",
  "signalements",
  "moderation",
  "reports",
  "appeals",
];
const admin = [
  ...moderator,
  "push-notifications",
  "promo-videos",
  "deliveries",
  "users",
  "flagged",
  "wholesale",
  "system-health",
  "finance",
  "delivery-live",
  "audit-logs",
  "security",
  "boosts",
  "driver-applications",
  "actions",
  "activity",
];
const superadmin = [
  ...admin,
  "stripe-payments",
  "refunds",
  "team",
  "services",
  "restaurants",
  "ai",
  "emergency",
  "rates",
  "vip",
  "broadcast-email",
  "broadcast-sms",
];
const catalog = MORE_MODULES.filter((m) => !["tv", "music"].includes(m.slug));
const history = readHistory(
  JSON.stringify({
    stars: MORE_MODULES.map((m) => m.slug),
    visits: Object.fromEntries(MORE_MODULES.map((m, i) => [m.slug, i + 1])),
  }),
);
// Evaluate the actual permission helper instead of parsing its source text.
const { adminPermissions } = load("adminAccessPolicy", path.join(__dirname, "../../api-server/src/lib/adminAccessPolicy.ts"));
assert.ok(fs.readFileSync(path.join(__dirname, "../../api-server/src/routes/admin.ts"), "utf8").includes("permissions: adminPermissions(role, hasFinanceAdminAccess(admin))"));

for (const [role, slugs, count] of [
  ["support", member, 6],
  ["moderator", moderator, 16],
  ["admin", admin, 34],
  ["superadmin", superadmin, 46],
]) {
  test(role + " retains exactly " + count + " native pages, including detail screens", () => {
    const permissions = adminPermissions(role, role === "admin" || role === "superadmin");
    const can = (key) => !!permissions[key];
    const visible = (m) => moduleVisible(m, role, can, role === "superadmin");
    const allowed = catalog.filter(visible);
    assert.deepEqual(allowed.map((m) => m.slug).sort(), [...slugs].sort());
    for (const m of catalog) assert.equal(adminPathAllowed(m.href, role, can), slugs.includes(m.slug), m.href);
    for (const m of COMMAND_MODULES.filter(visible)) assert.ok(slugs.includes(m.slug));
    for (const mode of ["all", "favorites", "recent"]) {
      assert.deepEqual(
        filterModules(allowed, "ht", "", mode, history)
          .map((m) => m.slug)
          .sort(),
        [...slugs].sort(),
      );
    }
    const tabs = BOTTOM_TABS.filter((t) => adminPathAllowed(t.href, role, can));
    assert.equal(tabs.length, role === "support" || role === "moderator" ? 2 : 5);
    assert.equal(
      new Set([...allowed, ...tabs].map((m) => m.href)).size +
        Number(slugs.includes("restaurants")) +
        Number(slugs.includes("support")),
      count,
    );
  });
}
test("support tickets remain available without moderation report rights, including legacy clients", () => {
  const permissions = adminPermissions("support", false);
  assert.equal(permissions.reports, true); // legacy installed support clients
  assert.equal(permissions.supportTickets, true);
  assert.equal(permissions.moderationReports, false);
  const can = (key) => !!permissions[key];
  assert.equal(adminPathAllowed("/admin/support", "support", can), true);
  assert.equal(adminPathAllowed("/admin/live-support", "support", can), true);
  assert.equal(adminPathAllowed("/admin/reports", "support", can), false);
  assert.equal(adminPathAllowed("/admin/flagged", "moderator", key => !!adminPermissions("moderator", false)[key]), false);
  assert.equal(adminPathAllowed("/admin/finance", "admin", key => !!adminPermissions("admin", false)[key]), false);
});
test("all modules are grouped once, and forbidden direct paths stay closed", () => {
  const ids = ADMIN_MODULE_GROUPS.flatMap((g) => g.slugs);
  assert.equal(ids.length, new Set(ids).size);
  for (const m of catalog.filter((m) => !m.hideInStoreBinary)) assert.ok(ids.includes(m.slug), m.slug);
  for (const m of [...catalog, ...BOTTOM_TABS])
    assert.equal(
      adminPathAllowed(m.href, "user", () => true),
      false,
    );
  assert.equal(
    adminPathAllowed("/admin/payments", "admin", () => false),
    false,
  );
  assert.equal(
    adminPathAllowed("/admin/support", "support", () => false),
    false,
  );
  assert.equal(
    adminPathAllowed("/admin/unknown", "superadmin", () => true),
    false,
  );
});
test("Creole search ignores accents and untrusted history cannot add routes", () => {
  assert.deepEqual(
    filterModules(catalog, "ht", "itilizate", "all", readHistory("invalid")).map((m) => m.slug),
    ["users"],
  );
  assert.deepEqual(
    filterModules(catalog, "ht", "", "favorites", readHistory('{"stars":["/admin/unknown"]}')),
    [],
  );
});
test("payment totals keep cents and refuse to mix currencies or assume missing amounts", () => {
  const pending = (net, currency = "USD") => ({ status: "pending", net, currency });
  assert.equal(amountText(0, "USD"), "$0.00");
  assert.equal(
    payoutSubtotal([pending(97.4), pending(0.1), { net: 300, status: "paid" }], "pending"),
    "$97.50",
  );
  assert.equal(payoutSubtotal([pending(4), pending(1, "HTG")], "pending"), "—");
  assert.equal(payoutSubtotal([pending(null)], "pending"), "—");
});

test("financial delivery actions are reserved for Super Admin", () => {
  for (const role of ["user", "support", "moderator", "admin", "superadmin"]) {
    assert.equal(adminPermissions(role, true).deliveryFinancialActions, role === "superadmin");
  }
});
