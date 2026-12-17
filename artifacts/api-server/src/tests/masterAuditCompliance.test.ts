import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { RESTAURANT_MENU_CATEGORIES } from "../lib/restaurantMenuCategoriesCatalog";
import { WHOLESALE_CATEGORIES } from "../lib/wholesaleTaxonomy";

const repoRoot = resolve(__dirname, "../../../..");

describe("Master audit compliance and taxonomy guarantees", () => {
  it("declares standard iOS Required Reason APIs across mobile app.json and ios-native PrivacyInfo.xcprivacy", () => {
    const appJson = JSON.parse(readFileSync(resolve(repoRoot, "artifacts/mobile/app.json"), "utf8"));
    const apiTypes = (appJson.expo?.ios?.privacyManifests?.NSPrivacyAccessedAPITypes ?? []) as Array<{
      NSPrivacyAccessedAPIType: string;
      NSPrivacyAccessedAPITypeReasons: string[];
    }>;
    const byType = Object.fromEntries(apiTypes.map((e) => [e.NSPrivacyAccessedAPIType, e.NSPrivacyAccessedAPITypeReasons]));
    expect(byType.NSPrivacyAccessedAPICategoryUserDefaults).toContain("CA92.1");
    expect(byType.NSPrivacyAccessedAPICategoryFileTimestamp).toContain("C617.1");
    expect(byType.NSPrivacyAccessedAPICategorySystemBootTime).toContain("35F9.1");
    expect(byType.NSPrivacyAccessedAPICategoryDiskSpace).toContain("E174.1");

    const plist = readFileSync(resolve(repoRoot, "artifacts/ios-native/Sources/PrivacyInfo.xcprivacy"), "utf8");
    expect(plist).toContain("NSPrivacyAccessedAPICategoryUserDefaults");
    expect(plist).toContain("NSPrivacyAccessedAPICategoryFileTimestamp");
    expect(plist).toContain("NSPrivacyAccessedAPICategorySystemBootTime");
    expect(plist).toContain("NSPrivacyAccessedAPICategoryDiskSpace");
  });

  it("removes anti-steering external checkout copy from mobile surfaces", () => {
    for (const rel of [
      "artifacts/mobile/app/boost.tsx",
      "artifacts/mobile/app/boost-renew.tsx",
      "artifacts/mobile/app/wholesale/seller/plans.tsx",
      "artifacts/mobile/app/services/digital/[id].tsx",
      "artifacts/mobile/locales/extraEn.ts",
      "artifacts/mobile/locales/extraFr.ts",
      "artifacts/mobile/locales/extraHt.ts",
      "artifacts/mobile/locales/extraEs.ts",
    ]) {
      const src = readFileSync(resolve(repoRoot, rel), "utf8");
      expect(src).not.toMatch(/complete on Flexa web|website checkout/i);
    }
  });

  it("provides interactive web account deletion on /delete-account", () => {
    const src = readFileSync(resolve(repoRoot, "artifacts/marketplace/src/pages/DeleteAccount.tsx"), "utf8");
    expect(src).toContain("/api/users/me");
    expect(src).toContain("delete-account-web-form");
    expect(src).toContain("/auth/login?redirect=/delete-account");
  });

  it("keeps expanded Restaurant menu and Wholesale categories synchronized across API, Web, and Mobile", () => {
    expect(RESTAURANT_MENU_CATEGORIES.length).toBe(19);
    expect(WHOLESALE_CATEGORIES.length).toBe(13);

    const webRest = readFileSync(resolve(repoRoot, "artifacts/marketplace/src/lib/restaurantMenuCategoriesCatalog.ts"), "utf8");
    const mobRest = readFileSync(resolve(repoRoot, "artifacts/mobile/lib/restaurantMenuCategoriesCatalog.ts"), "utf8");
    for (const cat of RESTAURANT_MENU_CATEGORIES) {
      expect(webRest).toContain(`slug: "${cat.slug}"`);
      expect(mobRest).toContain(`slug: "${cat.slug}"`);
    }

    const webWhol = readFileSync(resolve(repoRoot, "artifacts/marketplace/src/lib/wholesaleTaxonomy.ts"), "utf8");
    const mobWhol = readFileSync(resolve(repoRoot, "artifacts/mobile/lib/wholesaleTaxonomy.ts"), "utf8");
    for (const cat of WHOLESALE_CATEGORIES) {
      expect(webWhol).toContain(`slug: "${cat.slug}"`);
      expect(mobWhol).toContain(`slug: "${cat.slug}"`);
    }
  });

  it("exposes RBAC-guarded Admin category management CRUD endpoints", () => {
    const adminSrc = readFileSync(resolve(repoRoot, "artifacts/api-server/src/routes/admin.ts"), "utf8");
    expect(adminSrc).toContain('router.get("/admin/categories"');
    expect(adminSrc).toContain('router.post("/admin/categories"');
    expect(adminSrc).toContain('router.patch("/admin/categories/:id"');
    expect(adminSrc).toContain('router.delete("/admin/categories/:id"');
    expect(adminSrc).toContain("Cannot delete category still referenced by listings");
  });
});
