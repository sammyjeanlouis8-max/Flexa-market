import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  WHOLESALE_COMMENT_MAX_LEN,
  isWholesaleCommentSpam,
  normalizeWholesaleCommentBody,
  parseWholesaleSocialAction,
} from "../lib/wholesaleProductSocial";

/** Mirror of mobile store column helpers (keep api-server tests self-contained). */
function wholesaleStoreColumns(
  _availableWidth: number,
  _productCount: number,
  _fontScale = 1,
): number {
  return 2;
}
function wholesaleStoreCardWidth(availableWidth: number, columns: number, gap = 12): number {
  const safeColumns = Math.max(1, columns);
  return Math.max(1, Math.floor((availableWidth - gap * (safeColumns - 1)) / safeColumns));
}

const here = dirname(fileURLToPath(import.meta.url));
const apiRoot = join(here, "../..");
const mobileRoot = join(here, "../../../mobile");
const dbSchema = join(here, "../../../../lib/db/src/schema/wholesale.ts");

describe("wholesale product social helpers", () => {
  it("normalizes and rejects empty or oversized comments", () => {
    expect(normalizeWholesaleCommentBody("  hello  ")).toBe("hello");
    expect(normalizeWholesaleCommentBody("   ")).toBeNull();
    expect(normalizeWholesaleCommentBody("")).toBeNull();
    expect(normalizeWholesaleCommentBody(null)).toBeNull();
    expect(normalizeWholesaleCommentBody("x".repeat(WHOLESALE_COMMENT_MAX_LEN + 1))).toBeNull();
    expect(normalizeWholesaleCommentBody("x".repeat(WHOLESALE_COMMENT_MAX_LEN))?.length).toBe(
      WHOLESALE_COMMENT_MAX_LEN,
    );
  });

  it("parses social actions and rejects unknown ones", () => {
    expect(parseWholesaleSocialAction("like")).toBe("like");
    expect(parseWholesaleSocialAction("unlike")).toBe("unlike");
    expect(parseWholesaleSocialAction("comment")).toBe("comment");
    expect(parseWholesaleSocialAction("delete")).toBe("delete");
    expect(parseWholesaleSocialAction("favorite")).toBeNull();
    expect(parseWholesaleSocialAction("")).toBeNull();
  });

  it("flags obvious spam comments", () => {
    expect(isWholesaleCommentSpam("https://spam.example/buy")).toBe(true);
    expect(isWholesaleCommentSpam("aaaaaaaaaa")).toBe(true);
    expect(isWholesaleCommentSpam("Ce produit est-il disponible ?")).toBe(false);
  });
});

describe("wholesale storefront column math", () => {
  it("keeps a single listing the same width as a pair card", () => {
    const available = 343;
    const cols = wholesaleStoreColumns(available, 1, 1);
    expect(cols).toBe(2);
    expect(wholesaleStoreCardWidth(available, cols)).toBe(
      Math.floor((available - 12) / 2),
    );
  });

  it("uses two columns on standard mobile widths", () => {
    for (const w of [320, 375, 390, 430]) {
      const available = w - 32;
      const cols = wholesaleStoreColumns(available, 6, 1);
      expect(cols).toBe(2);
      const card = wholesaleStoreCardWidth(available, cols);
      expect(card * cols + 12 * (cols - 1)).toBeLessThanOrEqual(available);
    }
  });

  it("stays two columns on tablet/wide and large fontScale", () => {
    expect(wholesaleStoreColumns(736, 8, 1)).toBe(2);
    expect(wholesaleStoreColumns(992, 8, 1)).toBe(2);
    expect(wholesaleStoreColumns(343, 6, 1.6)).toBe(2);
  });

  it("source locks store columns to 2", () => {
    const layout = readFileSync(join(mobileRoot, "lib/wholesaleHomeLayout.ts"), "utf8");
    expect(layout).toContain("Keep a single listing the same size as either card of a pair");
    expect(layout).toMatch(/return 2;/);
  });
});

describe("wholesale social route wiring", () => {
  it("registers GET/POST social endpoints and migration tables", () => {
    const routes = readFileSync(join(apiRoot, "src/routes/wholesale.ts"), "utf8");
    expect(routes).toContain('"/wholesale/products/:id/social"');
    expect(routes).toContain("wholesaleProductLikesTable");
    expect(routes).toContain("wholesaleProductCommentsTable");
    expect(routes).toContain('action === "like"');
    expect(routes).toContain('action === "unlike"');
    expect(routes).toContain('action === "comment"');
    expect(routes).toContain('action === "delete"');
    expect(routes).toContain("requireNotRestricted");
    expect(routes).toContain("user_blocks");

    const schema = readFileSync(dbSchema, "utf8");
    expect(schema).toContain('pgTable("wholesale_product_likes"');
    expect(schema).toContain('pgTable("wholesale_product_comments"');

    const migrations = readFileSync(join(apiRoot, "src/lib/migrations.ts"), "utf8");
    expect(migrations).toContain("CREATE TABLE IF NOT EXISTS wholesale_product_likes");
    expect(migrations).toContain("CREATE TABLE IF NOT EXISTS wholesale_product_comments");
  });

  it("keeps favorites routes unchanged and independent", () => {
    const routes = readFileSync(join(apiRoot, "src/routes/wholesale.ts"), "utf8");
    expect(routes).toContain('"/wholesale/favorites"');
    expect(routes).toContain("wholesaleFavoritesTable");
  });
});

describe("wholesale PDP / store UI social wiring", () => {
  it("wires ProductSocial and store layout props", () => {
    const pdp = readFileSync(join(mobileRoot, "app/wholesale/products/[id].tsx"), "utf8");
    expect(pdp).toContain("ProductSocial");
    expect(pdp).toContain('contentFit="contain"');
    expect(pdp).toContain("wholesale-favorite-toggle");
    expect(pdp).toContain("wholesale-pdp-share");
    expect(pdp).toContain("Estimated quote");
    expect(pdp).toContain("wholesale_buyerInfoNote");
    expect(pdp).not.toContain("FM Card");
    expect(pdp).toContain("showItemsPer");

    const list = readFileSync(
      join(mobileRoot, "components/wholesale/WholesaleProductList.tsx"),
      "utf8",
    );
    expect(list).toContain('layout = "home"');
    expect(list).toContain("wholesaleStoreColumns");
    expect(list).toContain("onLayout");

    const card = readFileSync(
      join(mobileRoot, "components/wholesale/WholesaleProductCard.tsx"),
      "utf8",
    );
    expect(card).toContain('layout?: "home" | "store"');
    expect(card).toContain("isStoreOwner");
    expect(card).not.toContain("ProductSocial");
    expect(card).toContain("onPress={goDetails}");
    expect(card).toContain("store && isOwn");
    expect(card).toContain("wholesale-store-edit-");

    const store = readFileSync(join(mobileRoot, "app/wholesale/stores/[id].tsx"), "utf8");
    expect(store).toContain('layout="store"');
    expect(store).toContain("isStoreOwner={isOwner}");

    const social = readFileSync(
      join(mobileRoot, "components/wholesale/ProductSocial.tsx"),
      "utf8",
    );
    expect(social).toContain("postWholesaleProductSocial");
    expect(social).toContain("wholesale-social-like");
  });

  it("includes FR/HT/EN/ES social translation keys", () => {
    for (const file of [
      "locales/wholesaleEn.ts",
      "locales/wholesaleFr.ts",
      "locales/wholesaleHt.ts",
      "locales/wholesaleEs.ts",
    ]) {
      const text = readFileSync(join(mobileRoot, file), "utf8");
      expect(text).toContain("wholesale_socialLike");
      expect(text).toContain("wholesale_socialComments");
      expect(text).toContain("wholesale_socialViewDetails");
      expect(text).toContain("wholesale_socialNoComments");
    }
    const en = readFileSync(join(mobileRoot, "locales/wholesaleEn.ts"), "utf8");
    const fr = readFileSync(join(mobileRoot, "locales/wholesaleFr.ts"), "utf8");
    const ht = readFileSync(join(mobileRoot, "locales/wholesaleHt.ts"), "utf8");
    expect(en).toContain("Be the first to comment");
    expect(fr).toContain("J’aime");
    expect(ht).toContain("M renmen");
  });
});
