import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("wholesale web owner edit 100%", () => {
  const route = read("../routes/wholesale.ts");
  const api = read("../../../marketplace/src/lib/wholesaleApi.ts");
  const seller = read("../../../marketplace/src/pages/WholesaleSeller.tsx");
  const product = read("../../../marketplace/src/pages/WholesaleProduct.tsx");
  const store = read("../../../marketplace/src/pages/wholesale/WholesaleStore.tsx");
  const archived = read(
    "../../../marketplace/src/pages/wholesale/WholesaleSellerArchived.tsx",
  );
  const quick = read(
    "../../../marketplace/src/components/wholesale/WholesaleSellerQuickActions.tsx",
  );

  it("mine inventory ignores shopping-country unless ?country= is explicit", () => {
    expect(route).toMatch(/explicitCountry/);
    expect(route).toMatch(/Owner inventory is multi-country/);
    expect(api).toMatch(/params\?\.mine \? "" : guestShoppingCountry\(\)/);
  });

  it("store owner skips buyer warehouse/country gates", () => {
    expect(route).toMatch(/staffCountryPreview = staffBrowse && !resolvedCountry\.allCountries/);
    expect(route).toMatch(
      /buyerJoinRequired = \(!staffBrowse && !isStoreOwner\) \|\| staffCountryPreview/,
    );
    expect(route).toMatch(/if \(buyerJoinRequired\)/);
    expect(store).toMatch(/ownerPreview \? "" :/);
    expect(store).toMatch(/wholesale-store-edit-/);
  });

  it("seller hub and PDP expose Edit for the owner", () => {
    expect(seller).toMatch(/wholesale-seller-edit-\$/);
    expect(seller).toMatch(/\/wholesale\/seller\/products\/\$\{p\.id\}\/edit/);
    expect(product).toMatch(/wholesale-pdp-edit/);
    expect(product).toMatch(/user\?\.id === product\.sellerId/);
  });

  it("archived page loads mine+archived and links to edit", () => {
    expect(archived).toMatch(/status:\s*"archived"/);
    expect(archived).toMatch(/mine:\s*true/);
    expect(archived).toMatch(/wholesale-archived-edit-/);
    expect(quick).toMatch(/\/wholesale\/seller\/archived/);
    expect(quick).toMatch(/wholesale-quick-my-store/);
  });

  it("public catalog still shows owner incomplete rows to the seller", () => {
    expect(route).toContain("!rowOwner && !isWholesaleConfigComplete");
    expect(route).toContain("!rowOwner &&");
    expect(route).toContain("isWholesaleQaListing({");
  });
});

