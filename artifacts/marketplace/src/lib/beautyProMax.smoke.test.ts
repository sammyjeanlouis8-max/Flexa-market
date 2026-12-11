import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Client wiring smoke for Beauty Pro Max (review / reschedule / IDV / payout / admin). */
describe("beauty pro max client smoke", () => {
  const root = resolve(__dirname, "../../..");
  const marketApi = readFileSync(resolve(__dirname, "./beautyApi.ts"), "utf8");
  const confirmation = readFileSync(
    resolve(__dirname, "../pages/beauty/BookingConfirmation.tsx"),
    "utf8",
  );
  const appointments = readFileSync(
    resolve(__dirname, "../pages/beauty/MyAppointments.tsx"),
    "utf8",
  );
  const settings = readFileSync(
    resolve(__dirname, "../pages/beauty/center/Settings.tsx"),
    "utf8",
  );
  const admin = readFileSync(resolve(__dirname, "../pages/AdminBeauty.tsx"), "utf8");
  const mobileApi = readFileSync(resolve(root, "mobile/lib/beautyApi.ts"), "utf8");
  const mobileAppts = readFileSync(resolve(root, "mobile/app/beauty/my-appointments.tsx"), "utf8");
  const mobileShell = readFileSync(
    resolve(root, "mobile/components/beauty/BeautyShell.tsx"),
    "utf8",
  );
  const adminList = readFileSync(
    resolve(root, "mobile/components/admin/AdminActionList.tsx"),
    "utf8",
  );

  it("wires customer review + reschedule", () => {
    expect(confirmation).toContain("wantsReview");
    expect(confirmation).toContain("submitBeautyReview");
    expect(confirmation).toContain("beauty-review-form");
    expect(appointments).toContain("rescheduleBeautyAppointment");
    expect(mobileApi).toContain("export async function submitBeautyReview");
    expect(mobileApi).toContain("export async function rescheduleBeautyAppointment");
    expect(mobileAppts).toContain("submitBeautyReview");
    expect(mobileAppts).toContain("rescheduleBeautyAppointment");
  });

  it("exposes identity + payout + admin queue", () => {
    expect(marketApi).toContain("fetchBeautyBusinessIdentity");
    expect(marketApi).toContain("submitBeautyBusinessIdentity");
    expect(marketApi).toContain("fetchBeautyAdminIdentityPending");
    expect(settings).toContain("StripeConnectPanel");
    expect(settings).toContain("submitBeautyBusinessIdentity");
    expect(admin).toContain('"identity"');
    expect(admin).toContain("decideBeautyIdentity");
    expect(admin).toContain('"reports"');
    expect(admin).toContain('"audit"');
  });

  it("hides QA/E2E seed salons from public beauty lists", () => {
    expect(marketApi).toContain("export function isBeautyQaFixture");
    expect(marketApi).toContain("isBeautyQaFixture(b)");
    expect(mobileApi).toContain("export function isBeautyQaFixture");
    expect(mobileApi).toContain("isBeautyQaFixture(b)");
  });

  it("adds native favorites/map/center revenue-reviews + admin depth", () => {
    expect(mobileShell).toContain('href: "/beauty/favorites"');
    expect(mobileApi).toContain("export async function fetchBeautyFavorites");
    expect(mobileApi).toContain("export async function fetchBeautyCenterRevenue");
    expect(readFileSync(resolve(root, "mobile/app/beauty/favorites.tsx"), "utf8")).toContain(
      "fetchBeautyFavorites",
    );
    expect(readFileSync(resolve(root, "mobile/app/beauty/map.tsx"), "utf8")).toContain(
      "fetchBeautyBusinesses",
    );
    expect(readFileSync(resolve(root, "mobile/app/beauty/center-revenue.tsx"), "utf8")).toContain(
      "fetchBeautyCenterRevenue",
    );
    expect(readFileSync(resolve(root, "mobile/app/beauty/center-reviews.tsx"), "utf8")).toContain(
      "replyToBeautyReview",
    );
    expect(adminList).toContain("IDV QUEUE");
  });
});
