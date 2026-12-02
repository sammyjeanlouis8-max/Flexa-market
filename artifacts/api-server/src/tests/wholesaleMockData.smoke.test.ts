import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "dist" || name === "node_modules") continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

describe("wholesale production mock data removal", () => {
  it("removes fabricated Hotel Karibe / earnings ledgers from wholesale screens", () => {
    const files = [
      ...walk(join(root, "marketplace/src/pages/wholesale")),
      ...walk(join(root, "mobile/app/wholesale")),
      join(root, "marketplace/src/lib/wholesaleDemo.ts"),
    ];
    const banned = [
      /Hotel Karibe/,
      /SuperMax/,
      /Event Pro/,
      /\$4,280/,
      /\$8\.4k/,
      /WHOLESALE_INQUIRIES/,
      /WHOLESALE_WAREHOUSES/,
      /const ALL = \[/,
      /const SAVED = \[/,
      /value=\{186\}/,
      /\/messages\?userId=/,
    ];
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const re of banned) {
        if (re.test(text)) offenders.push(`${file} :: ${re}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("conversation card dedupe avoids productId substring ILIKE", () => {
    const wholesale = readFileSync(join(root, "api-server/src/routes/wholesale.ts"), "utf8");
    expect(wholesale).not.toMatch(/ILIKE \$\{`%"productId":\$\{productId\}%`\}/);
    expect(wholesale).toMatch(/Product is not active/);
    expect(wholesale).toMatch(/Active products require a verified, active warehouse/);
  });

  it("earnings screens declare revenue tracking unavailable", () => {
    const earningsMobile = readFileSync(join(root, "mobile/app/wholesale/seller/earnings.tsx"), "utf8");
    const earningsWeb = readFileSync(join(root, "marketplace/src/pages/wholesale/WholesaleSellerEarnings.tsx"), "utf8");
    expect(earningsMobile).toMatch(/Revenue tracking unavailable|earningsUntracked/);
    expect(earningsWeb).toMatch(/Revenue tracking unavailable|earningsUntracked/);
    expect(earningsMobile).toMatch(/items=\{\[\]\}/);
  });
});
