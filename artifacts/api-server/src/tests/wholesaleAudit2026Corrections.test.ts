import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { serializePublicWarehouse } from "../lib/wholesaleWarehouseVerification";

const routes = readFileSync(join(__dirname, "../routes/wholesale.ts"), "utf8");
const quotes = readFileSync(join(__dirname, "../routes/wholesaleQuotes.ts"), "utf8");
const webCity = readFileSync(
  join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleCity.tsx"),
  "utf8",
);
const webNotifications = readFileSync(
  join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleNotifications.tsx"),
  "utf8",
);
const chrome = readFileSync(
  join(__dirname, "../../../marketplace/src/components/wholesale/alibaba/AlibabaChrome.tsx"),
  "utf8",
);
const help = readFileSync(
  join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleHelp.tsx"),
  "utf8",
);

describe("wholesale audit 2026 corrections", () => {
  it("inquiry qty does not oracle stock when showStock=false", () => {
    expect(routes).toContain("inquiryIncludeStock");
    expect(routes).toMatch(/inquiryIncludeStock && !validateWholesaleQuantity/);
    expect(routes).toMatch(/!inquiryIncludeStock/);
  });

  it("products API accepts city filter for city pages", () => {
    expect(routes).toContain('String(req.query.city');
    expect(routes).toContain("warehouseCity");
  });

  it("public warehouse serialization redacts email and phone", () => {
    const pub = serializePublicWarehouse({
      id: 1,
      sellerId: 9,
      name: "Depot",
      country: "Haiti",
      region: "Ouest",
      city: "Port-au-Prince",
      address: "Rue Test",
      postalCode: null,
      placeId: null,
      addressSource: "manual",
      email: "leak@example.com",
      phone: "+50911111111",
      coverImageUrl: null,
      description: null,
      latitude: 18.5,
      longitude: -72.3,
      photos: [],
      logoUrl: null,
      warehouseType: "commercial",
      addressVisibility: "public",
      acceptsCustomers: true,
      documents: ["https://example.com/doc.pdf"],
      verificationStatus: "verified",
      verificationMethod: null,
      verificationReason: null,
      verificationEvidence: {},
      verifiedAt: new Date(),
      verifiedBy: 1,
      rejectionReason: null,
      reviewSubmittedAt: null,
      autoApproveAt: null,
      rejectedAt: null,
      rejectedBy: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any);
    expect(pub?.email).toBeNull();
    expect(pub?.phone).toBeNull();
  });

  it("earnings uses settlement helper instead of hardcoded payoutsClaimed true", () => {
    expect(routes).toContain("getWholesaleSellerSettlementStatus");
    expect(routes).toMatch(/payoutsClaimed:\s*settlement\.payoutsClaimed/);
    expect(routes).not.toMatch(/payoutsClaimed:\s*true/);
  });

  it("admin countries aggregates live product counts", () => {
    const countries = routes.split('router.get("/wholesale/admin/countries"')[1].split("router.get(")[0];
    expect(countries).toContain('catalogFilter("wholesale_products", catalogCountries(req.user!))');
    expect(countries).toContain('eq(wholesaleProductsTable.status, "active")');
    expect(countries).toContain('reviewStatus, "approved"');
    expect(countries).toContain("group.products += Number(row.products)");
  });

  it("store profile verificationStatus derives from verified depots", () => {
    expect(routes).toContain("verificationStatus: verifiedDepot ? \"verified\" : \"unverified\"");
  });

  it("team invites require accept before managed access", () => {
    expect(routes).toContain("wholesaleTeamMembersTable");
    const viewer = readFileSync(join(__dirname, "../lib/wholesaleViewer.ts"), "utf8");
    expect(viewer).toContain('eq(wholesaleTeamMembersTable.status, "active")');
    expect(routes).toContain("/wholesale/seller/team/accept");
    expect(routes).toContain("Verify a depot before inviting team members");
  });

  it("seller featured count is scoped to the seller", () => {
    expect(routes).toContain("sellerFeatured");
    expect(routes).toMatch(/featured:\s*sellerFeatured\.length/);
  });

  it("commerce mutates exclude moderators", () => {
    for (const [path, record] of [
      ["quotations/:id/payment-request", "quote"],
      ["orders/:id/ship", "order"],
    ]) {
      const handler = quotes.split(`router.post("/wholesale/${path}"`)[1].split("router.")[0];
      expect(handler).toContain(
        `${record}.sellerId !== userId && !(isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "${record}", id))`,
      );
      expect(handler).toContain("res.status(403)");
    }
  });

  it("web city and notifications load live APIs", () => {
    expect(webCity).toContain("WholesaleLiveProductsPage");
    expect(webCity).toContain("city={cityName");
    expect(webNotifications).toContain("fetchWholesaleNotifications");
    expect(webNotifications).not.toMatch(/items=\{\[\]\}/);
  });

  it("camera search does not claim visual/CV mode", () => {
    expect(chrome).toContain("filenameSearch");
    expect(chrome).not.toMatch(/visual=1/);
  });

  it("help copy reflects quote-then-pay (not chat-only forever)", () => {
    expect(help).toContain("helpStepPay");
    expect(help).not.toMatch(/chat, no buy button/);
  });

  it("web seller media/hours/boost/availability load live APIs", () => {
    const media = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleSellerMedia.tsx"),
      "utf8",
    );
    const hoursPage = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleSellerHours.tsx"),
      "utf8",
    );
    const boost = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleSellerBoost.tsx"),
      "utf8",
    );
    const availability = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleSellerAvailability.tsx"),
      "utf8",
    );
    const dash = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleSellerDashboard.tsx"),
      "utf8",
    );
    expect(media).toContain("fetchWholesaleSellerMedia");
    expect(hoursPage).toContain("wholesaleSellerSettings");
    expect(boost).toContain("updateWholesaleProduct");
    expect(availability).toContain("fetchWholesaleInventory");
    expect(dash).toContain('t("wholesale.addProduct"');
    expect(dash).not.toMatch(/label: "My listings"/);
    expect(routes).toContain("normalizeWholesaleHours");
    expect(routes).toContain("hours: nextHours");
  });
});
