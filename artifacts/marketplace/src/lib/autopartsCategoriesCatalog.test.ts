import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import {
  AUTOPARTS_PRIMARY_CATEGORIES,
  autopartsCategoryImagePath,
} from "./autopartsCategoriesCatalog.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));

describe("autoparts category catalog", () => {
  it("exposes 20 unique category slugs and local photo paths", () => {
    assert.equal(AUTOPARTS_PRIMARY_CATEGORIES.length, 20);
    const slugs = AUTOPARTS_PRIMARY_CATEGORIES.map((c) => c.slug);
    assert.equal(new Set(slugs).size, 20);
    for (const cat of AUTOPARTS_PRIMARY_CATEGORIES) {
      assert.equal(cat.photo, autopartsCategoryImagePath(cat.slug));
      assert.ok(cat.photo.startsWith("/images/autoparts/categories/"));
      assert.ok(cat.photo.endsWith(".jpg"));
    }
  });

  it("ships a unique bundled jpg for every category slug", () => {
    const publicDir = resolve(__dirname, "../../public/autoparts/categories");
    const digests = new Set<string>();
    for (const cat of AUTOPARTS_PRIMARY_CATEGORIES) {
      const file = resolve(publicDir, `${cat.slug}.jpg`);
      assert.ok(existsSync(file), `missing asset for ${cat.slug}`);
      const digest = createHash("sha256").update(readFileSync(file)).digest("hex");
      assert.ok(!digests.has(digest), `duplicate photograph reused for ${cat.slug}`);
      digests.add(digest);
    }
    assert.equal(digests.size, 20);
  });
});
