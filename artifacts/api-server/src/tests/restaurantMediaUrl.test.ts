import { describe, expect, it } from "vitest";

/**
 * Mirrors mobile `isHttpsImageUrl` contract — dish photos may be absolute HTTPS
 * or `/api/storage/...` Wasabi proxy paths. Rejecting storage paths caused
 * false "food image required" errors on dishes that already had a photo.
 */
function isValidRestaurantImageUrl(url: string | null | undefined): boolean {
  const u = String(url || "").trim();
  if (!u) return false;
  if (/^(data:|blob:|file:)/i.test(u)) return false;
  if (/^https?:\/\//i.test(u)) return true;
  if (/^\/api\/storage\//i.test(u)) return true;
  return false;
}

describe("restaurant dish photo URL acceptance", () => {
  it("accepts https CDN and /api/storage proxy paths", () => {
    expect(isValidRestaurantImageUrl("https://cdn.example/food.jpg")).toBe(true);
    expect(isValidRestaurantImageUrl("http://cdn.example/food.jpg")).toBe(true);
    expect(isValidRestaurantImageUrl("/api/storage/wasabi/restaurants/dish.jpg")).toBe(true);
  });

  it("rejects local / ephemeral schemes that cannot publish", () => {
    expect(isValidRestaurantImageUrl("file:///tmp/x.jpg")).toBe(false);
    expect(isValidRestaurantImageUrl("blob:https://app/1")).toBe(false);
    expect(isValidRestaurantImageUrl("data:image/png;base64,aaa")).toBe(false);
    expect(isValidRestaurantImageUrl("")).toBe(false);
  });
});
