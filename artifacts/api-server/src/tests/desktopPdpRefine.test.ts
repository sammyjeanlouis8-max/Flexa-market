/**
 * Desktop PDP refine — gallery-dominant stage, calm buy box, primary Add to Cart.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(
  resolve(__dirname, "../../../marketplace/src/pages/ListingDetail.tsx"),
  "utf8",
);
const stageIdx = src.indexOf('data-testid="pdp-desktop-stage"');
const panelIdx = src.indexOf('data-testid="pdp-purchase-panel"');
const stage = src.slice(Math.max(0, stageIdx - 200), stageIdx + 400);
const panel = src.slice(panelIdx, panelIdx + 6000);
const shareBlock = src.slice(
  src.indexOf("Share + Favorite"),
  src.indexOf("Share + Favorite") + 500,
);

describe("desktop PDP refine", () => {
  it("keeps a gallery-dominant three-column stage", () => {
    expect(stageIdx).toBeGreaterThan(-1);
    expect(stage).toContain("1.35fr");
    expect(src).toContain('data-testid="pdp-gallery"');
    expect(src).toContain("lg:max-h-[min(72vh,560px)]");
  });

  it("makes Add to Cart the primary desktop CTA and demotes Buy Now", () => {
    expect(panelIdx).toBeGreaterThan(-1);
    expect(panel).toContain("button-add-to-cart-desktop");
    expect(panel).toContain("h-12");
    expect(panel).toContain("bg-[#FFD814]");
    expect(panel).toContain("button-buy-now-desktop");
    expect(panel).toContain("border border-[#F97316]/70");
    expect(panel).not.toMatch(/Almost out|ALMOST SOLD OUT|CYBER MONDAY/i);
  });

  it("keeps share/favorite off the desktop hero overlay", () => {
    expect(shareBlock).toContain("lg:hidden");
    expect(src).toContain("button-share-listing-desktop");
    expect(src).toContain("button-search-similar-desktop");
  });
});
