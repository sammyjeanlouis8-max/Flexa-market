import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("global web desktop layout", () => {
  it("keeps Auto Parts cover photos compact and the registration form readable", () => {
    const register = read("pages/autoparts/Register.tsx");
    assert.match(register, /max-w-\[1100px\]/);
    assert.match(register, /max-h-\[220px\]/);
    assert.match(register, /h-24 w-24/);
    assert.doesNotMatch(register, /aspect-video w-full/);
  });

  it("centers module shells at the desktop container width", () => {
    assert.match(read("components/services/ServicesShell.tsx"), /maxWidth: 1440/);
    assert.match(read("components/autoparts/AutopartsShell.tsx"), /maxWidth: wide \? 1440 : 1100/);
    assert.match(read("components/restaurant/RestaurantShell.tsx"), /maxWidth: 1440/);
    assert.match(read("components/wholesale/WholesaleShell.tsx"), /mx-auto w-full max-w-\[1600px\]/);
    assert.match(read("components/beauty/BeautyShell.tsx"), /maxWidth: 1440/);
    assert.match(read("pages/Search.tsx"), /max-w-\[1440px\]/);
  });

  it("uses a denser home product grid on desktop without changing mobile columns", () => {
    const css = read("index.css");
    assert.match(css, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
    assert.match(css, /repeat\(4, minmax\(0, 1fr\)\)/);
    assert.match(css, /repeat\(6, minmax\(0, 1fr\)\)/);
  });

  it("keeps wholesale action buttons compact", () => {
    const buttons = read("components/wholesale/wholesaleButtons.ts");
    assert.match(buttons, /wholesaleBtnBase\s*=\s*"[^"]*\bmin-h-11\b/);
    assert.match(buttons, /\bw-fit max-w-full\b/);
  });

  it("keeps later home grid rules from restoring oversized desktop columns", () => {
    const css = read("index.css");
    const start = css.indexOf("@media (min-width: 768px) {\n  .fm-home-grid");
    const tail = css.slice(start, css.indexOf(".fw-product-grid"));
    assert.match(tail, /repeat\(4, minmax\(0, 1fr\)\)/);
    assert.match(tail, /repeat\(6, minmax\(0, 1fr\)\)/);
    assert.doesNotMatch(tail, /repeat\(8, minmax\(0, 1fr\)\)/);
  });

  it("caps category, restaurant, and wholesale media on desktop", () => {
    assert.match(read("components/services/ServicesCategoryCard.tsx"), /lg:h-\[190px\]/);
    assert.match(read("components/restaurant/RestaurantCard.tsx"), /lg:h-\[168px\]/);
    assert.match(read("pages/restaurant/RestaurantDetail.tsx"), /lg:h-\[220px\]/);
    assert.match(read("components/wholesale/WholesaleHeroBanner.tsx"), /lg:h-\[220px\]/);
    assert.match(read("pages/Home.tsx"), /maxWidth: 1440/);
    assert.match(read("pages/autoparts/AddProduct.tsx"), /max-w-\[1100px\]/);
    assert.match(read("pages/autoparts/AddProduct.tsx"), /md:grid-cols-2/);
    assert.match(read("pages/restaurant/AddRestaurant.tsx"), /h-24 w-24 rounded-full/);
    assert.match(read("pages/Cart.tsx"), /md:max-w-\[1100px\]/);
    assert.match(read("pages/Settings.tsx"), /md:max-w-\[880px\]/);
    assert.match(read("components/Footer.tsx"), /max-w-\[1440px\]/);
    const gallery = read("components/wholesale/WholesaleGallery.tsx");
    assert.ok(gallery.includes("lg:h-[min(55dvh,28rem)]"));
    assert.match(gallery, /object-contain/);
    assert.match(read("pages/autoparts/ProductDetail.tsx"), /max-h-\[240px\]/);
    assert.match(read("App.tsx"), /MyListingsRedirect/);
    assert.match(read("pages/WholesaleProduct.tsx"), /<WholesaleGallery\b[^>]*photos=\{product\.images \?\? \[\]\}/);
  });

  it("matches promotional homepage grids to the regular product grid columns", () => {
    const css = read("index.css");
    assert.match(css, /--fm-home-columns: 4/);
    assert.match(css, /--fm-home-columns: 5/);
    assert.match(css, /--fm-home-columns: 6/);
    assert.match(css, /repeat\(var\(--fm-home-columns\), minmax\(0, 1fr\)\)/);
    assert.match(read("pages/Home.tsx"), /fm-home-unified-promo-grid/);
    assert.match(read("lib/boostAdControls.ts"), /homePromoCardLimit/);
    assert.match(read("pages/Home.tsx"), /viewportWidth >= 1024 \? homePromoCardLimit\(viewportWidth\)/);
  });
});
