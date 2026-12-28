import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WHOLESALE_FR } from "../../../mobile/locales/wholesaleFr";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const chrome = readFileSync(
  join(root, "marketplace/src/components/wholesale/alibaba/AlibabaChrome.tsx"),
  "utf8",
);
const seller = readFileSync(
  join(root, "marketplace/src/pages/WholesaleSeller.tsx"),
  "utf8",
);
const nativeShell = readFileSync(
  join(root, "mobile/components/wholesale/WholesaleShell.tsx"),
  "utf8",
);
const wholesaleApi = readFileSync(join(root, "api-server/src/routes/wholesale.ts"), "utf8");

describe("wholesale Alibaba parity — Local + depot-first", () => {
  it("web bottom Local always opens Flexa Market", () => {
    expect(chrome).toMatch(/AlibabaMobileBottomNav/);
    expect(chrome).toMatch(/href: "\/"/);
    expect(chrome).toMatch(/alibaba-nav-local-market/);
    expect(chrome).toMatch(/navLocal/);
    // Must not route Local to Fabricants/warehouses anymore.
    expect(chrome).not.toMatch(
      /href: "\/wholesale\/warehouses",\s*\n\s*label: t\("wholesale\.navLocal"/,
    );
  });

  it("native bottom Local exits to Flexa Market tabs", () => {
    expect(nativeShell).toMatch(/key: "local"/);
    expect(nativeShell).toMatch(/wholesale-nav-local-market/);
    expect(nativeShell).toMatch(/router\.replace\("\/\(tabs\)"/);
    expect(nativeShell).toContain("tx(tab.labelKey, tab.fallback)");
    expect(nativeShell).toContain('labelKey: "wholesale_tabHome"');
    expect(nativeShell).toContain('labelKey: "wholesale_tabOrders"');
    expect(WHOLESALE_FR.wholesale_tabHome).toBe("Accueil");
    expect(WHOLESALE_FR.wholesale_tabOrders).toBe("Commandes");
  });

  it("web seller hard-gates publish behind verified depot", () => {
    expect(seller).toMatch(/wholesale-depot-required-gate/);
    expect(seller).toMatch(/verifiedWarehouses\.length === 0/);
    expect(seller).toMatch(/\/wholesale\/seller\/warehouse/);
    expect(seller).toMatch(/showForm && verifiedWarehouses\.length > 0/);
  });

  it("API still requires verified warehouse for active publish", () => {
    expect(wholesaleApi).toMatch(/warehouseId/);
    expect(wholesaleApi).toMatch(/verificationStatus/);
    expect(wholesaleApi).toMatch(/verified/);
  });
});
