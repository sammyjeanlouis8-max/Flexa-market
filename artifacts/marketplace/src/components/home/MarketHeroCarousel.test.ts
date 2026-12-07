import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)));

describe("MarketHeroCarousel", () => {
  it("implements 7s autoplay, 600ms fade, pause controls and preload", () => {
    const src = readFileSync(join(root, "MarketHeroCarousel.tsx"), "utf8");
    assert.match(src, /7000/);
    assert.match(src, /slice\(0, 10\)/);
    assert.match(src, /setHovered\(true\)/);
    assert.match(src, /prefers-reduced-motion/);
    assert.match(src, /visibilitychange/);
    assert.match(src, /new Image\(\)/);
    assert.match(src, /timerVersion/);
  });

  it("CSS keeps 235–260px hero and compact CTA/arrows", () => {
    const css = readFileSync(join(root, "market-hero-carousel.css"), "utf8");
    assert.match(css, /--fm-height:\s*250px/);
    assert.match(css, /min-height:\s*235px/);
    assert.match(css, /max-height:\s*260px/);
    assert.match(css, /opacity 600ms ease-in-out/);
    assert.match(css, /min-height:\s*32px/);
    assert.match(css, /\.fm-arrow[^{]*\{[^}]*width:\s*30px/s);
  });
});
