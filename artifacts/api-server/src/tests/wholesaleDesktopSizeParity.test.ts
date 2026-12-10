import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");

/** Wholesale desktop tiles must match Flexa Market `.fm-home-grid` density. */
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

  it("defines fw-product-grid with the same column breakpoints as fm-home-grid", () => {
    expect(css).toMatch(/\.fw-product-grid\s*\{/);
    expect(css).toMatch(
      /\.fw-product-grid\s*\{[\s\S]*?grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/,
    );
    expect(css).toMatch(
      /@media \(min-width: 768px\)\s*\{[\s\S]*?\.fw-product-grid\s*\{[\s\S]*?repeat\(5,/,
    );
    expect(css).toMatch(
      /@media \(min-width: 1200px\)\s*\{[\s\S]*?\.fw-product-grid\s*\{[\s\S]*?repeat\(6,/,
    );
    expect(css).toMatch(
      /@media \(min-width: 1440px\)\s*\{[\s\S]*?\.fw-product-grid\s*\{[\s\S]*?repeat\(8,/,
    );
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
