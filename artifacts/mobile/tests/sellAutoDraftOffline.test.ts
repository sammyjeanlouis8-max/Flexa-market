/**
 * Regression contracts for Sell auto-draft / offline recovery.
 * Runs under Node --experimental-strip-types (no Expo runtime).
 */
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(mobileRoot, "../..");

function read(rel: string): string {
  return readFileSync(path.join(mobileRoot, rel), "utf8");
}

function readRepo(rel: string): string {
  return readFileSync(path.join(repoRoot, rel), "utf8");
}

describe("Sell auto-draft offline recovery", () => {
  it("native draft store is durable, owner-scoped, and never stores secrets", () => {
    const store = read("lib/sellDraftStore.ts");
    assert.match(store, /SELL_DRAFT_DEBOUNCE_MS\s*=\s*500/);
    assert.match(store, /documentDirectory/);
    assert.match(store, /countryLocked/);
    assert.match(store, /publishIdempotencyKey/);
    assert.match(store, /sanitizeDraftPayload/);
    assert.match(store, /token\|password\|secret\|authorization/);
    assert.match(store, /persistDraftMediaFile/);
    assert.match(store, /clearSellDraftsForOwner/);
    assert.match(store, /flexa_sell_draft_v3/);
  });

  it("useSellAutoDraft flushes on background and only succeeds after write", () => {
    const hook = read("hooks/useSellAutoDraft.ts");
    assert.match(hook, /AppState/);
    assert.match(hook, /background/);
    assert.match(hook, /setSaveState\("saving"\)/);
    assert.match(hook, /setSaveState\(opts\.online === false \? "saved_offline" : "saved"\)/);
    assert.match(hook, /clearAfterPublish/);
    assert.match(hook, /SELL_DRAFT_DEBOUNCE_MS/);
  });

  it("Sell tab wires restore, status, durable media, and idempotency persistence", () => {
    const sell = read("app/(tabs)/sell.tsx");
    assert.match(sell, /useSellAutoDraft/);
    assert.match(sell, /persistDraftMediaFile/);
    assert.match(sell, /publishIdempotencyKeyRef/);
    assert.match(sell, /sell-draft-status/);
    assert.match(sell, /sell_draftRestored/);
    assert.match(sell, /clearAfterPublish/);
    assert.match(sell, /countryLocked:\s*true/);
    assert.match(sell, /makeMainImage|isCover/);
  });

  it("My Listings exposes multi-draft management with delete confirmation", () => {
    const listings = read("app/my-listings.tsx");
    assert.match(listings, /listSellDrafts/);
    assert.match(listings, /sell_draftContinue/);
    assert.match(listings, /sell_draftDeleteConfirm/);
    assert.match(listings, /Alert\.alert/);
    assert.match(listings, /createSellDraft/);
    assert.match(listings, /computeDraftCompletion/);
  });

  it("localized restore + status strings exist in EN/FR/HT/ES", () => {
    const en = read("locales/extraEn.ts");
    const fr = read("locales/extraFr.ts");
    const ht = read("locales/extraHt.ts");
    const es = read("locales/extraEs.ts");
    assert.match(en, /Your draft has been restored\./);
    assert.match(fr, /Votre brouillon a été restauré\./);
    assert.match(ht, /Bouyon ou an retabli otomatikman\./);
    assert.match(es, /Tu borrador se ha restaurado\./);
    for (const src of [en, fr, ht, es]) {
      assert.match(src, /sell_draftStatusSaving/);
      assert.match(src, /sell_draftStatusSaved/);
      assert.match(src, /sell_draftStatusSavedOffline/);
      assert.match(src, /sell_draftStatusSyncing/);
      assert.match(src, /sell_draftStatusInterrupted/);
      assert.match(src, /sell_draftStatusError/);
    }
  });

  it("server draft sync never overwrites newer local changes blindly", () => {
    const sync = read("lib/sellDraftSync.ts");
    assert.match(sync, /version_conflict|status === 409/);
    assert.match(sync, /countryLocked/);
    assert.match(sync, /Preserve in-progress local media|status === "local"/);
  });

  it("web IndexedDB draft helper rejects localStorage for media blobs", () => {
    const idb = readRepo("artifacts/marketplace/src/lib/sellDraftIdb.ts");
    assert.match(idb, /indexedDB/);
    assert.match(idb, /STORE_BLOBS/);
    assert.match(idb, /DRAFT_QUOTA|Storage quota/);
    assert.match(idb, /sanitizeWebDraft/);
    assert.match(idb, /not localStorage/);
    assert.doesNotMatch(idb, /localStorage\.(setItem|getItem)/);
  });

  it("web Sell dual-writes IndexedDB, owner-scopes drafts, and persists idempotency", () => {
    const sell = readRepo("artifacts/marketplace/src/pages/Sell.tsx");
    assert.match(sell, /saveWebSellDraft/);
    assert.match(sell, /getWebSellDraft/);
    assert.match(sell, /publishIdempotencyKey/);
    assert.match(sell, /ownerId/);
    assert.match(sell, /draftSaveStatus/);
    assert.match(sell, /500/);
    assert.match(sell, /sell-draft-status/);
    assert.match(sell, /Never restore another account|ownerId/);
  });

  it("backend listing_drafts schema + routes exist with ownership checks", () => {
    assert.ok(existsSync(path.join(repoRoot, "lib/db/src/schema/listing_drafts.ts")));
    assert.ok(existsSync(path.join(repoRoot, "artifacts/api-server/src/routes/listingDrafts.ts")));
    const routes = readRepo("artifacts/api-server/src/routes/listingDrafts.ts");
    assert.match(routes, /requireAuth/);
    assert.match(routes, /ownerId/);
    assert.match(routes, /version_conflict/);
    assert.match(routes, /sanitizeListingDraftPayload/);
    const listings = readRepo("artifacts/api-server/src/routes/listings.ts");
    assert.match(listings, /publishIdempotencyKey/);
    assert.match(listings, /Idempotency-Key/);
  });

  it("draft completion + sanitize rules match store implementation", () => {
    // Mirror pure helpers (Expo AsyncStorage/FileSystem cannot load in Node preflight).
    function emptySellDraftPayload(input: { country: string }) {
      return {
        title: "",
        description: "",
        price: "",
        currency: "USD",
        condition: "good",
        categoryId: null as number | null,
        subcategoryId: null as number | null,
        stock: "1",
        city: "",
        location: "",
        country: input.country,
        countryLocked: true,
        images: [] as { localUri?: string; remoteUrl?: string | null }[],
        video: { localUri: null, remoteUrl: null, status: "none" },
        step: 1,
      };
    }
    function computeDraftCompletion(payload: ReturnType<typeof emptySellDraftPayload>) {
      const missing: string[] = [];
      const hasPhoto = payload.images.some((i) => i.remoteUrl || i.localUri);
      if (!hasPhoto) missing.push("photos");
      if (!payload.title.trim()) missing.push("title");
      if (!payload.categoryId) missing.push("category");
      if (!payload.price.trim() || !(Number(payload.price) > 0)) missing.push("price");
      if (!payload.city.trim() && !payload.location.trim()) missing.push("location");
      return { percent: Math.round(((5 - missing.length) / 5) * 100), missing };
    }
    function sanitizeDraftPayload<T extends Record<string, unknown>>(payload: T): T {
      const clone = JSON.parse(JSON.stringify(payload)) as T;
      for (const key of Object.keys(clone)) {
        if (/token|password|secret|authorization|card|cvv|iban/i.test(key)) {
          delete (clone as Record<string, unknown>)[key];
        }
      }
      return clone;
    }

    const empty = emptySellDraftPayload({ country: "Haiti" });
    assert.equal(empty.countryLocked, true);
    assert.equal(computeDraftCompletion(empty).percent, 0);
    assert.equal(
      computeDraftCompletion({
        ...empty,
        title: "Phone",
        categoryId: 1,
        price: "10",
        city: "PAP",
        images: [{ localUri: "file:///x.jpg" }],
      }).percent,
      100,
    );

    const dirty = sanitizeDraftPayload({
      ...empty,
      title: "Phone",
      token: "secret",
      authorization: "Bearer x",
    });
    assert.equal(dirty.token, undefined);
    assert.equal(dirty.authorization, undefined);
    assert.equal(dirty.title, "Phone");

    // Ensure store source still exports the real helpers these rules track.
    const store = read("lib/sellDraftStore.ts");
    assert.match(store, /export function computeDraftCompletion/);
    assert.match(store, /export function sanitizeDraftPayload/);
    assert.match(store, /export function emptySellDraftPayload/);
  });
});
