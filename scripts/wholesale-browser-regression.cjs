// Run against the local production build with Playwright Core and its browsers installed.
// WEB_DIST=... WK=1 node scripts/wholesale-browser-regression.cjs selects WebKit.
// Network is intercepted. All sample data stays inside this browser context.
let pageNumber = 0;
const { chromium, webkit } = require("playwright-core"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = path.resolve(
  process.env.WEB_DIST || "artifacts/marketplace/dist/public",
);
const images = Array.from(
  { length: 6 },
  (_, i) =>
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160"><text x="20" y="40">' +
        i +
        "</text></svg>",
    ),
);
const product = {
  id: 12,
  title: "Gallery test",
  sellerId: 2,
  sellerName: "Test",
  country: "Haiti",
  unitPrice: "1",
  currency: "USD",
  minOrderQty: 12,
  quantityIncrement: 1,
  stockQuantity: 24,
  stockVisible: true,
  wholesaleUnitType: "bag",
  itemsPerPackage: 1,
  tiers: [],
  status: "published",
  images,
  videos: [],
};
const seller = {
  seller: { id: 2, name: "Test", country: "Haiti" },
  products: [product],
  warehouses: [],
  ratings: [],
  profile: { businessName: "Test", settings: {} },
  pagination: { hasMore: false, limit: 24, offset: 0 },
};
const pd = { product };
const store = "/wholesale/stores/2",
  detail = "/wholesale/products/12";
async function open(browser) {
  const page = await browser.newPage({
    viewport: { width: 430, height: 932 },
    hasTouch: true,
    serviceWorkers: "block",
  });
  page.count = 1;
  page.num = 3;
  page.on("pageerror", (e) => console.log("error", e.message.slice(0, 150)));
  await page.route("**/*", (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      k = u.pathname;
    if (req.method() !== "GET") return route.abort();
    if (k === "/api/wholesale/stores/2")
      return route.fulfill({
        json: {
          ...seller,
          products: Array.from({ length: page.count }, (_, i) => ({
            ...seller.products[0],
            id: 12 + i,
          })),
          pagination: { ...seller.pagination, total: page.count },
        },
      });
    if (k === "/api/wholesale/products/12")
      return route.fulfill({
        json: {
          ...pd,
          product: {
            ...pd.product,
            images: Array.from({ length: page.num }, (_, i) => images[i]),
          },
        },
      });
    if (k === "/api/wholesale/products")
      return route.fulfill({ json: { products: [pd.product] } });
    if (k.endsWith("/social")) return route.fulfill({ json: { comments: [] } });
    if (u.hostname !== "localhost" || k.startsWith("/api"))
      return route.abort();
    let file = path.resolve(root, "." + k);
    if (!file.startsWith(root + "/")) return route.abort();
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory())
      file = root + "/index.html";
    return route.fulfill({ path: file });
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "flexamarket_shopping_location",
      JSON.stringify({ country: "Haiti" }),
    ),
  );
  return page;
}
const grid = "[data-testid=wholesale-store-products]",
  gal = "[data-testid=wholesale-pdp-gallery]";
async function visit(p, url) {
  await p.goto("http://localhost" + url + "?fixture=" + pageNumber++, {
    waitUntil: "domcontentloaded",
  });
  await p.locator(url === store ? grid : gal).waitFor({ timeout: 20000 });
  await p.waitForTimeout(650);
}
async function swipe(p, el, dir = 1) {
  const b = await el.boundingBox(),
    y = b.y + b.height * 0.48;
  const session = await p.context().newCDPSession(p);
  for (let i = 0; i <= 14; i++) {
    await session.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [
        { x: b.x + b.width * (0.5 + dir * (0.32 - (0.64 * i) / 14)), y },
      ],
    });
    await p.waitForTimeout(16);
  }
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await session.detach();
  await p.waitForTimeout(550);
}
const wk = !!process.env.WK;
const engine = wk ? "WebKit" : "Chrome";
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function pinch(p, el) {
  const b = await el.boundingBox(),
    y = b.y + b.height * 0.45,
    x = b.x + b.width / 2;
  const s = await p.context().newCDPSession(p);
  for (let i = 0; i <= 12; i++) {
    let w = 30 + i * 6;
    await s.send("Input.dispatchTouchEvent", {
      type: i ? "touchMove" : "touchStart",
      touchPoints: [
        { x: x - w, y, id: 1 },
        { x: x + w, y, id: 2 },
      ],
    });
    await delay(20);
  }
  await s.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await s.detach();
  await delay(240);
}
async function main() {
  const browser = await (wk ? webkit : chromium).launch(
    wk
      ? { executablePath: process.env.WK_PATH }
      : {
          executablePath: process.env.CHROME || chromium.executablePath(),
          args: ["--disable-dev-shm-usage"],
        },
  );
  try {
    console.log(engine, browser.version());
    const p = await open(browser);
    const panel = p.locator("[data-wholesale-scroll]");
    const back = p.locator("[data-testid=wholesale-back]:visible");
    const view = p.locator("[data-testid=wholesale-swipe]").first();
    const count = p.locator("[data-testid=wholesale-image-count]").first();
    const thumb = p.locator(gal + " [aria-pressed]");
    const check = async (i, n) => {
      await delay(300);
      assert.equal(await count.textContent(), i + "/" + n);
      if (n > 1)
        assert.equal(
          await thumb.nth(i - 1).getAttribute("aria-pressed"),
          "true",
        );
      assert.equal(await view.locator("img[aria-hidden=false]").count(), 1);
    };
    await visit(p, detail);
    await check(1, 3);
    if (!wk) {
      await swipe(p, view);
      await check(2, 3);
      await swipe(p, view, -1);
      await check(1, 3);
      console.log("PASS touch swipe both directions");
    }
    await thumb.nth(2).click();
    await check(3, 3);
    await view.press("ArrowLeft");
    await check(2, 3);
    const plus = p.getByRole("button", { name: "+", exact: true }).first();
    await plus.click();
    const input = p.locator("input[type=number]").first();
    assert.equal(await input.inputValue(), "13");
    const seller = p.locator('a[href="/wholesale/stores/2"]').first();
    await panel.evaluate((el) => (el.scrollTop = 185));
    await delay(400);
    const y = await panel.evaluate((el) => el.scrollTop);
    await seller.click();
    await p.locator(grid).waitFor();
    await delay(440);
    await back.click();
    await count.waitFor();
    await check(2, 3);
    assert.equal(await input.inputValue(), "13");
    const y2 = await panel.evaluate((el) => el.scrollTop);
    console.log("scroll", y, y2);
    assert(y > 0);
    assert(Math.abs(y - y2) < 3);
    console.log("PASS return to detail with quantity, image, scroll");
    await p.goForward();
    await p.locator(grid).waitFor();
    await p.goBack();
    await count.waitFor();
    await check(2, 3);
    console.log("PASS browser history");
    await view.click();
    const dlg = p.locator("dialog[open]");
    await dlg.waitFor();
    const full = dlg.locator("[data-testid=wholesale-swipe]");
    assert.equal(
      await dlg.locator("[data-testid=wholesale-image-count]").textContent(),
      "2/3",
    );
    if (!wk) {
      await swipe(p, full, -1);
      assert.equal(
        await dlg.locator("[data-testid=wholesale-image-count]").textContent(),
        "1/3",
      );
      await pinch(p, full);
    } else await full.click();
    const transform = await full
      .locator("img[aria-hidden=false]")
      .evaluate((el) => el.style.transform);
    console.log("zoom", transform);
    assert(!transform.includes("scale(1)"));
    await full.click();
    await dlg.getByRole("button", { name: /close/i }).click();
    await dlg.waitFor({ state: "hidden" });
    console.log("PASS fullscreen, zoom, close");
    await visit(p, store);
    await back.click();
    await p.waitForURL("**/wholesale", { timeout: 8000 });
    console.log("PASS store fallback");
    await visit(p, detail);
    await back.click();
    await p.waitForURL("**/wholesale", { timeout: 8000 });
    console.log("PASS product fallback");
    const card = p.locator('[data-testid="wholesale-product-12"]').first();
    await card.waitFor();
    const summary = await card.locator("..").innerText();
    assert(summary.startsWith(product.title));
    const price = summary.slice(product.title.length).trim();
    assert.match(price, /1[.,]00/);
    assert.match(price, /12/);
    assert.match(price, /24/);
    const supplierLink = card.locator("..").locator('a[href="/wholesale/stores/2"]');
    assert.equal(await supplierLink.count(), 1);
    assert.match(await supplierLink.innerText(), /Test/);
    await card.click();
    await seller.waitFor();
    assert.equal(await input.inputValue(), String(product.minOrderQty));
    console.log("PASS home shows unit price, minimum, visible inventory and supplier link");
    await p.setViewportSize({ width: 1440, height: 960 });
    await p.goto("http://localhost/wholesale/search?q=rice");
    const keyword = p.getByTestId("wholesale-desktop-search");
    const supplier = p.getByTestId("wholesale-filter-supplier");
    await supplier.fill("Test");
    await keyword.fill("beans");
    await keyword.press("Enter");
    await card.click();
    await view.waitFor();
    await back.click();
    await supplier.waitFor();
    assert.equal(await keyword.inputValue(), "beans");
    assert.equal(await supplier.inputValue(), "Test");
    console.log("PASS search keyword and filter survive a product visit");
    await p.setViewportSize({ width: 430, height: 932 });
    for (const n of [1, 2, 3, 6]) {
      p.num = n;
      await visit(p, detail);
      await check(1, n);
      if (n > 1) {
        await thumb.last().click();
        await check(n, n);
        await view.press("ArrowRight");
        await check(n, n);
        await view.press("ArrowLeft");
        await check(n - 1, n);
      }
      console.log("PASS images", n);
    }
    for (const n of [1, 2, 3, 5, 12]) {
      p.count = n;
      await visit(p, store);
      for (const [width, height, cols] of [
        [320, 620, 2],
        [430, 932, 2],
        [768, 1024, 3],
        [932, 430, 3],
        [1440, 1000, 6],
      ]) {
        await p.setViewportSize({ width, height });
        await delay(180);
        const d = await p.locator(grid).evaluate((el) => {
          const box = el.getBoundingClientRect();
          return {
            width: box.width,
            cols: getComputedStyle(el).gridTemplateColumns.split(" ").length,
            card: [...el.children].map((c) => {
              const r = c.getBoundingClientRect(),
                img = c.querySelector("img").getBoundingClientRect();
              return [r.x - box.x, r.width, img.width, img.height];
            }),
          };
        });
        assert.equal(d.card.length, n);
        assert.equal(d.cols, cols);
        for (const [i, [x, w, a, b]] of d.card.entries()) {
          assert(Math.abs(x - (i % cols) * (w + 12)) < 1, JSON.stringify(d));
          assert(Math.abs(a - b) < 1);
          assert(Math.abs(w - (d.width - (cols - 1) * 12) / cols) < 1);
        }
      }
      console.log("PASS grid count", n, "5 sizes");
    }
    await p.setViewportSize({ width: 430, height: 932 });
    await delay(500);
    const storeProduct = p.locator(grid + " a").nth(0);
    // A store without a cover has a shorter header. Keep the link visible
    // so Playwright's click does not scroll it back into view after sampling.
    await panel.evaluate((el) => (el.scrollTop = 180));
    await delay(250);
    const sy = await panel.evaluate((el) => el.scrollTop);
    await storeProduct.click();
    await count.waitFor();
    await back.click();
    await p.locator(grid).waitFor();
    await delay(850);
    const sy2 = await panel.evaluate((el) => el.scrollTop);
    console.log("store scroll", sy, sy2);
    assert(sy > 0 && Math.abs(sy - sy2) < 3);
    console.log("PASS store scroll");
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
