import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateListingDraftVersionSync,
  sanitizeListingDraftPayload,
} from "../lib/listingDraftSync";

const apiRoot = resolve(__dirname, "..");

describe("listing drafts sync", () => {
  it("schema defines owner-scoped drafts with version and unique client id", () => {
    const schema = readFileSync(
      resolve(apiRoot, "../../../lib/db/src/schema/listing_drafts.ts"),
      "utf8",
    );
    expect(schema).toMatch(/listingDraftsTable/);
    expect(schema).toMatch(/ownerId/);
    expect(schema).toMatch(/clientDraftId/);
    expect(schema).toMatch(/payload.*jsonb/is);
    expect(schema).toMatch(/version/);
    expect(schema).toMatch(/publishIdempotencyKey/);
    expect(schema).toMatch(/listing_drafts_owner_client_draft_uidx/);
    expect(schema).toMatch(/listing_drafts_owner_idx/);
  });

  it("routes are mounted before listings and require auth", () => {
    const routes = readFileSync(resolve(apiRoot, "routes/listingDrafts.ts"), "utf8");
    const index = readFileSync(resolve(apiRoot, "routes/index.ts"), "utf8");
    expect(routes).toMatch(/GET.*\/listings\/drafts/);
    expect(routes).toMatch(/PUT.*\/listings\/drafts\/:clientDraftId/);
    expect(routes).toMatch(/DELETE.*\/listings\/drafts\/:clientDraftId/);
    expect(routes).toMatch(/requireAuth/);
    expect(routes).toMatch(/version_conflict/);
    expect(routes).toMatch(/sanitizeListingDraftPayload/);
    expect(index).toMatch(/listingDraftsRouter/);
    expect(index.indexOf("router.use(listingDraftsRouter)")).toBeLessThan(
      index.indexOf("router.use(listingsRouter)"),
    );
  });

  it("create listing publish idempotency remains on POST /listings", () => {
    const listings = readFileSync(resolve(apiRoot, "routes/listings.ts"), "utf8");
    expect(listings).toMatch(/publishIdempotencyKey/);
    expect(listings).toMatch(/listings_seller_publish_idempotency/);
    expect(listings).toMatch(/Idempotency-Key/);
  });

  it("strips authorization-like keys from draft payload", () => {
    const clean = sanitizeListingDraftPayload({
      title: "Phone",
      Authorization: "Bearer secret",
      nested: { access_token: "x", ok: true },
    });
    expect(clean).toEqual({ title: "Phone", nested: { ok: true } });
  });

  describe("evaluateListingDraftVersionSync", () => {
    it("rejects stale client versions", () => {
      expect(evaluateListingDraftVersionSync(1, 2)).toEqual({ action: "conflict" });
    });

    it("accepts matching or ahead client versions and increments server version", () => {
      expect(evaluateListingDraftVersionSync(2, 2)).toEqual({
        action: "save",
        nextVersion: 3,
      });
      expect(evaluateListingDraftVersionSync(5, 2)).toEqual({
        action: "save",
        nextVersion: 3,
      });
    });

    it("creates first revision from empty server state", () => {
      expect(evaluateListingDraftVersionSync(0, null)).toEqual({
        action: "save",
        nextVersion: 1,
      });
      expect(evaluateListingDraftVersionSync(1, null)).toEqual({
        action: "save",
        nextVersion: 1,
      });
    });
  });
});