import { describe, expect, it } from "vitest";
import {
  canAccessRestaurantStaff,
  parseRestaurantAdminStatusFilter,
  RESTAURANT_PUBLIC_LISTING_STATUSES,
  staffBypassesCustomerGeoFilters,
} from "../lib/restaurantAccess";

describe("Super Admin restaurant visibility helpers", () => {
  it("grants staff access only to Super Admin", () => {
    expect(canAccessRestaurantStaff({ isSuperAdmin: true })).toBe(true);
    expect(canAccessRestaurantStaff({ role: "superadmin" })).toBe(true);
    expect(canAccessRestaurantStaff({ role: "admin", isAdmin: true })).toBe(false);
    expect(canAccessRestaurantStaff({ role: "user" })).toBe(false);
  });

  it("bypasses customer distance filters for Super Admin ops", () => {
    expect(
      staffBypassesCustomerGeoFilters({ staff: true }),
    ).toBe(true);
    expect(
      staffBypassesCustomerGeoFilters({ staff: true, enforceRadius: true }),
    ).toBe(false);
    expect(
      staffBypassesCustomerGeoFilters({ staff: false }),
    ).toBe(false);
  });

  it("parses admin status filters without inventing invalid codes", () => {
    expect(parseRestaurantAdminStatusFilter("all")).toBeNull();
    expect(parseRestaurantAdminStatusFilter("published")).toBe("published");
    expect(parseRestaurantAdminStatusFilter("under_review")).toBe("under_review");
    expect(parseRestaurantAdminStatusFilter("suspended")).toBe("suspended");
    expect(parseRestaurantAdminStatusFilter("not-a-status")).toBeNull();
  });

  it("keeps public listing statuses narrow for customers", () => {
    expect(RESTAURANT_PUBLIC_LISTING_STATUSES.has("published")).toBe(true);
    expect(RESTAURANT_PUBLIC_LISTING_STATUSES.has("approved")).toBe(true);
    expect(RESTAURANT_PUBLIC_LISTING_STATUSES.has("suspended")).toBe(false);
    expect(RESTAURANT_PUBLIC_LISTING_STATUSES.has("draft")).toBe(false);
  });
});

describe("restaurant discover Super Admin contract (source)", () => {
  it("documents that GET /restaurants staff ops skip radius + public-only status", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const src = readFileSync(join(__dirname, "../routes/restaurants.ts"), "utf8");
    expect(src).toMatch(/bypassCustomerGeo/);
    expect(src).toMatch(/previewAsCustomer/);
    expect(src).toMatch(/includeAllStatuses/);
    expect(src).toMatch(/staffBypassesCustomerGeoFilters/);
    // Admin list must not reference radiusKm
    const adminBlock = src.slice(src.indexOf('router.get("/admin/restaurants"'));
    const adminList = adminBlock.slice(0, adminBlock.indexOf('router.get("/admin/restaurants/identity'));
    expect(adminList).not.toMatch(/radiusKm/);
    expect(adminList).toMatch(/requireSuperAdmin/);
    expect(adminList).toMatch(/businessType/);
  });
});
