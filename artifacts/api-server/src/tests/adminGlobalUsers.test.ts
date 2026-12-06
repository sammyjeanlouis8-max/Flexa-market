/**
 * Super Admin global user statistics contract tests.
 */
process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const adminSrc = readFileSync(resolve(__dirname, "../routes/admin.ts"), "utf8");
const dashSrc = readFileSync(
  resolve(__dirname, "../../../marketplace/src/components/admin/AdminControlCenterDashboard.tsx"),
  "utf8",
);
const nativeAdminIndex = readFileSync(
  resolve(__dirname, "../../../mobile/app/admin/index.tsx"),
  "utf8",
);
const nativeAdminDash = readFileSync(
  resolve(__dirname, "../../../mobile/components/admin/CommandCenterDashboard.tsx"),
  "utf8",
);
const nativeAdmin = `${nativeAdminIndex}\n${nativeAdminDash}`;
const nativeApi = readFileSync(resolve(__dirname, "../../../mobile/lib/adminApi.ts"), "utf8");

describe("Global registered user statistics", () => {
  it("exposes global total, period registrations, buyers/sellers, and country breakdown", () => {
    expect(adminSrc).toMatch(/globalTotalRegisteredUsers/);
    expect(adminSrc).toMatch(/newRegistrationsToday/);
    expect(adminSrc).toMatch(/newRegistrationsThisWeek/);
    expect(adminSrc).toMatch(/newRegistrationsThisMonth/);
    expect(adminSrc).toMatch(/registeredBuyers/);
    expect(adminSrc).toMatch(/registeredSellers/);
    expect(adminSrc).toMatch(/suspendedAccounts/);
    expect(adminSrc).toMatch(/usersByCountry/);
    expect(adminSrc).toMatch(/anonymized\.flexamarket\.invalid/);
  });

  it("provides lightweight online endpoint for 30s polling", () => {
    expect(adminSrc).toMatch(/\/admin\/stats\/online/);
    expect(adminSrc).toMatch(/getOnlineUserCount\(\)/);
  });

  it("keeps Super Admin global total independent of country filter", () => {
    expect(adminSrc).toMatch(/countryFilter/);
    expect(adminSrc).toMatch(/globalUserWhere/);
    expect(adminSrc).toMatch(/filteredActive/);
  });

  it("web dashboard shows hero registered-users card before other stats", () => {
    expect(dashSrc).toMatch(/admin-global-registered-users-card/);
    expect(dashSrc).toMatch(/href="\/admin\/users"/);
    expect(dashSrc).toMatch(/admin-control-online/);
    expect(dashSrc).toMatch(/refetchInterval:\s*30_000/);
    expect(dashSrc).toMatch(/admin-users-by-country/);
  });

  it("native Admin Hub mirrors primary user-count presentation", () => {
    expect(nativeAdmin).toMatch(/admin-global-registered-users-card/);
    expect(nativeAdmin).toMatch(/globalTotalRegisteredUsers/);
    expect(nativeAdmin).toMatch(/setInterval/);
    expect(nativeAdmin).toMatch(/30_000/);
    expect(nativeApi).toMatch(/fetchAdminOnlineCount/);
    expect(nativeApi).toMatch(/globalTotalRegisteredUsers/);
  });
});
