import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { listingHasUsableImageSql } from "../lib/listingMedia";

describe("listing media SQL prefilter", () => {
  it("normalizes whitespace and preserves case-insensitive storage paths", () => {
    const query = new PgDialect().sqlToQuery(listingHasUsableImageSql(sql`ARRAY['image']::text[]`)).sql;
    expect(query).toContain("regexp_replace(raw_image");
    expect(query).toContain("~* '^/api/storage/objects/.+'");
    expect(query).toContain("~* '^/objects/.+'");
    expect(query).toContain("NOT ILIKE '%placehold.co%'");
  });
  it("public filtering and startup cleanup share one conservative predicate", () => {
    const source = readFileSync(resolve(__dirname, "../lib/listingMedia.ts"), "utf8");
    expect(source).toContain("AND NOT (\${listingHasUsableImageSql()})");
    expect(source.match(/FROM unnest\(/g)).toHaveLength(1);
  });
});
