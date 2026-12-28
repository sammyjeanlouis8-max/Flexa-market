import { expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { pool } from "@workspace/db";
import { listingHasUsableImageSql, hasUsableListingImage } from "../lib/listingMedia";

it.runIf(process.env.FLEXA_LISTING_MEDIA_DB_TEST === "1")("does not exclude valid legacy photo URLs before JS validation", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  expect([url.hostname, url.pathname]).toEqual(["127.0.0.1", "/flexa_qa"]);
  const predicate = new PgDialect().sqlToQuery(listingHasUsableImageSql(sql.raw("$1::text[]"))).sql;
  for (const images of [
    ["  https://cdn.example.com/a.jpg  "],
    ["\t/objects/legacy.jpg\n"],
    ["/API/STORAGE/OBJECTS/legacy.jpg"],
    ["/api/storage/wasabi-image?%6b%65%79=products%2Fphoto.jpg"],
    ["", "https://placehold.co/123"],
    ["/objects/"],
    ["/api/storage/wasabi-image?key="],
  ]) {
    const result = await pool.query("SELECT " + predicate + " AS usable", [images]);
    expect(result.rows[0].usable, JSON.stringify(images)).toEqual(hasUsableListingImage(images));
  }
});
