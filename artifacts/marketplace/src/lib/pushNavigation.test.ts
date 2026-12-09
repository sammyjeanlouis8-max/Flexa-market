import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clearPendingPush,
  conversationIdFromPath,
  normalizePushPath,
  PENDING_PUSH_KEY,
  PENDING_PUSH_TTL_MS,
  readPendingPush,
  shouldResumePendingPushFromStorage,
} from "./pushNavigation";

describe("shouldResumePendingPushFromStorage", () => {
  it("allows auth gates only", () => {
    assert.equal(shouldResumePendingPushFromStorage("/"), false);
    assert.equal(shouldResumePendingPushFromStorage("/messages/12"), false);
    assert.equal(shouldResumePendingPushFromStorage("/auth/login"), true);
    assert.equal(shouldResumePendingPushFromStorage("/auth/login?next=%2Fmessages%2F1"), true);
    assert.equal(shouldResumePendingPushFromStorage("/login"), true);
    assert.equal(shouldResumePendingPushFromStorage("/profile/edit"), true);
  });
});

describe("readPendingPush", () => {
  it("expires after TTL and clears storage", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      removeItem: (k: string) => { store.delete(k); },
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    const now = 1_700_000_000_000;
    storage.setItem(PENDING_PUSH_KEY, JSON.stringify({
      path: "/messages/9",
      time: now - PENDING_PUSH_TTL_MS - 1,
    }));
    assert.equal(readPendingPush(storage, "https://flexamarket.com", "/", now), null);
    assert.equal(store.has(PENDING_PUSH_KEY), false);
  });

  it("returns a fresh message path", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      removeItem: (k: string) => { store.delete(k); },
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    const now = 1_700_000_000_000;
    storage.setItem(PENDING_PUSH_KEY, JSON.stringify({
      path: "/messages/9",
      time: now - 60_000,
    }));
    assert.equal(readPendingPush(storage, "https://flexamarket.com", "/", now), "/messages/9");
  });
});

describe("normalizePushPath / conversationIdFromPath", () => {
  it("accepts same-origin conversation links", () => {
    assert.equal(
      normalizePushPath("/messages/42", "https://flexamarket.com"),
      "/messages/42",
    );
    assert.equal(conversationIdFromPath("/messages/42"), 42);
  });

  it("clearPendingPush removes the key", () => {
    const store = new Map<string, string>([[PENDING_PUSH_KEY, "x"]]);
    clearPendingPush({ removeItem: (k) => { store.delete(k); } });
    assert.equal(store.has(PENDING_PUSH_KEY), false);
  });
});
