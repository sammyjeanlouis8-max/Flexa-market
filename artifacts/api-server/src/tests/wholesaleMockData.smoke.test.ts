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
      /Portland Cement/,
      /Haitian Black Beans/,
      /PV Construction Depot/,
      /value=\{186\}/,
      /value=\{42\}/,
      /value=\{57\}/,
      /value=\{23\}/,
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

  it("earnings screens load verified paid-order revenue (no fabricated ledgers)", () => {
    const earningsMobile = readFileSync(join(root, "mobile/app/wholesale/seller/earnings.tsx"), "utf8");
    const earningsWeb = readFileSync(join(root, "marketplace/src/pages/wholesale/WholesaleSellerEarnings.tsx"), "utf8");
    // Pro Max: real Stripe-paid wholesale orders only — never chat GMV or demo ledgers.
    expect(earningsMobile).toMatch(/fetchSellerEarnings/);
    expect(earningsWeb).toMatch(/fetchWholesaleSellerEarnings/);
    expect(earningsMobile).toMatch(/Paid order revenue|wholesale_earningsPaidTitle|verified paid/i);
    expect(earningsWeb).toMatch(/Paid order revenue|earningsPaidTitle|verified paid/i);
    expect(earningsMobile).not.toMatch(/Revenue tracking unavailable|earningsUntracked/);
    expect(earningsWeb).not.toMatch(/Revenue tracking unavailable|earningsUntracked/);
    expect(earningsMobile).not.toMatch(/items=\{\[\]\}/);
  });
});
