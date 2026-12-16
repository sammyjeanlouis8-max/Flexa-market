import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");

/** Wholesale keeps the two-column native storefront on phones. */
describe("wholesale desktop size parity with Flexa Market", () => {
  const css = readFileSync(join(root, "marketplace/src/index.css"), "utf8");
  const shell = readFileSync(
    join(root, "marketplace/src/components/wholesale/WholesaleShell.tsx"),
    "utf8",
  );
  const chrome = readFileSync(
    join(root, "marketplace/src/components/wholesale/alibaba/AlibabaChrome.tsx"),
    "utf8",
  );
  const home = readFileSync(join(root, "marketplace/src/pages/FlexaWholesale.tsx"), "utf8");
  const desktop = readFileSync(
    join(root, "marketplace/src/components/wholesale/WholesaleDesktopChrome.tsx"),
    "utf8",
  );

  it("shows two cards on phones and up to six on desktop", () => {
    expect(css).toMatch(/\.fw-product-grid\s*\{[^}]*repeat\(2,/);
    for (const [width, columns] of [[768, 3], [1024, 4], [1280, 5], [1440, 6]]) {
      const block = css.split(`@media (min-width: ${width}px)`).some((part, i) =>
        i > 0 && part.split("@media")[0].includes(`.fw-product-grid {`) &&
        part.split("@media")[0].includes(`repeat(${columns},`));
      expect(block).toBe(true);
    }
  });

  it("uses full desktop shell width like Market (1600px)", () => {
    expect(shell).toMatch(/max-w-\[1600px\]/);
    expect(desktop).toMatch(/max-w-\[1600px\]/);
  });

  it("wires featured, top makers, and manufacturer rows to fw-product-grid", () => {
    expect(home).toMatch(/fw-product-grid/);
    expect(chrome).toMatch(/fw-product-grid/);
    expect(chrome).toMatch(/block min-w-0 w-full/);
  });
});
