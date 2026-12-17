import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");

describe("listing moderation seller notify", () => {
  it("exposes localized Message System helper", () => {
    const src = readFileSync(join(root, "lib/listingModerationNotify.ts"), "utf8");
    expect(src).toMatch(/notifySellerListingModeration/);
    expect(src).toMatch(/SYSTEM_NOTIFICATIONS_TYPE/);
    expect(src).toMatch(/moderation_pending/);
    expect(src).toMatch(/moderation_approved/);
    expect(src).toMatch(/anba egzamen/i);
    expect(src).toMatch(/en examen/i);
    expect(src).toMatch(/under review/i);
  });

  it("create listing notifies seller for pending and approved paths", () => {
    const src = readFileSync(join(root, "routes/listings.ts"), "utf8");
    expect(src).toMatch(/notifySellerListingModeration/);
    expect(src).toMatch(/event: moderationStatus === "rejected" \? "rejected" : "pending"/);
    expect(src).toMatch(/event: "approved"/);
  });

  it("admin approve/reject use Message System notify", () => {
    const src = readFileSync(join(root, "routes/admin.ts"), "utf8");
    expect(src).toMatch(/notifySellerListingModeration/);
    expect(src).toMatch(/event: "approved"/);
    expect(src).toMatch(/event: "rejected"/);
  });
});
