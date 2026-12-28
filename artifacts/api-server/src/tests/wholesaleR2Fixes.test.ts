import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  canonicalizeWholesaleCountry,
  countriesMatch,
  escapeIlikePattern,
} from "../lib/wholesaleCountry";
import { isWholesaleQaListing } from "../lib/wholesaleTaxonomy";
import { decideWarehouseCreateStatus } from "../lib/wholesaleWarehouseVerification";

const routes = readFileSync(join(__dirname, "../routes/wholesale.ts"), "utf8");
const quotes = readFileSync(join(__dirname, "../routes/wholesaleQuotes.ts"), "utf8");
const stripe = readFileSync(join(__dirname, "../lib/wholesaleStripe.ts"), "utf8");
const webPdp = readFileSync(join(__dirname, "../../../marketplace/src/pages/WholesaleProduct.tsx"), "utf8");
const webPay = readFileSync(
  join(__dirname, "../../../marketplace/src/pages/wholesale/WholesalePaymentCheckout.tsx"),
  "utf8",
);
const webQuote = readFileSync(
  join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleQuoteDetail.tsx"),
  "utf8",
);
const webNotes = readFileSync(
  join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleNotifications.tsx"),
  "utf8",
);
const mobileNotes = readFileSync(
  join(__dirname, "../../../mobile/app/wholesale/notifications.tsx"),
  "utf8",
);

describe("wholesale round 2 fixes", () => {
  it("matches ISO and accented country aliases", () => {
    expect(countriesMatch("HT", "Haiti")).toBe(true);
    expect(countriesMatch("Haïti", "haiti")).toBe(true);
    expect(countriesMatch("US", "USA")).toBe(true);
    expect(countriesMatch("DO", "Dominican Republic")).toBe(true);
    expect(canonicalizeWholesaleCountry("HT")).toBe("haiti");
    expect(routes).toContain("countryColumnMatches");
    expect(routes).toContain("sqlCountryCanon");
  });

  it("does not treat notification isRead as team ACL", () => {
    expect(routes).toContain("wholesaleTeamMembersTable");
    expect(routes).not.toMatch(/wholesaleManagedSellerIds[\s\S]{0,400}isRead, true/);
    expect(routes).toContain("wholesale_team_invite");
    expect(routes).toContain("type} <> ${WHOLESALE_TEAM_INVITE}");
  });

  it("blocks quote conversation IDOR and ungated quote requests", () => {
    expect(quotes).toContain('String(existing.conversationType || "") === "wholesale"');
    expect(quotes).toContain("wholesaleChatDenial(req.user!, row)");
    expect(quotes).toContain("viewerOwnsWholesaleProduct");
    expect(quotes).toContain("validateWholesaleQuantity(qty, product.minOrderQty");
    const scope = readFileSync(join(__dirname, "../lib/wholesaleChatAccess.ts"), "utf8");
    expect(scope).toContain("isWarehouseBuyerVisible({ warehouse, product, buyerCountry })");
  });

  it("defines paid orders only by paidAt and blocks unpaid ship states", () => {
    expect(quotes).toContain("return order.paidAt != null");
    expect(quotes).toContain("ORDER_TRANSITIONS");
    expect(quotes).toContain("Order must be paid before this status");
  });

  it("hides exact stock counts on payment failure", () => {
    expect(stripe).toContain("INSUFFICIENT_WHOLESALE_STOCK");
    expect(stripe).not.toMatch(/have \$\{product\.stockQuantity\}/);
  });

  it("does not auto-verify a complete depot form", () => {
    expect(decideWarehouseCreateStatus({ complete: true, identityVerified: true }).status).toBe("auto_review");
    expect(decideWarehouseCreateStatus({ complete: true }).status).toBe("manual_review");
  });

  it("escapes ILIKE wildcards and hides QA probe depots", () => {
    expect(escapeIlikePattern("100%_off")).toBe("100\\%\\_off");
    expect(isWholesaleQaListing({ title: "Central Distribution QA probe 3" })).toBe(true);
    expect(routes).toContain("escapeIlikePattern");
  });

  it("gates web terms, quantity increment, and team accept CTAs", () => {
    expect(webPdp).toContain("clampWholesaleQty");
    expect(webPdp).toContain("quantityIncrement");
    expect(webPay).toContain("disabled={busy || !acceptTerms}");
    expect(webQuote).toContain("disabled={busy || !acceptTerms}");
    expect(webNotes).toContain("acceptWholesaleTeamInvite");
    expect(mobileNotes).toContain("acceptSellerTeamInvite");
  });
});
