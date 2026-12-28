import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  conversationHeaderAvatarUrl,
  conversationHeaderTitle,
  isModuleScopedConversation,
} from "./conversationDisplay";

describe("conversationHeaderAvatarUrl", () => {
  it("uses beauty business logo over personal avatar", () => {
    assert.equal(
      conversationHeaderAvatarUrl({
        conversationType: "beauty",
        beautyBusinessId: 3,
        listingImage: "https://cdn.example/extase-logo.png",
        otherUserAvatar: "/flexa-logo-v2.png",
      }),
      "https://cdn.example/extase-logo.png",
    );
  });

  it("falls back to peer avatar for normal listings", () => {
    assert.equal(
      conversationHeaderAvatarUrl({
        conversationType: "listing",
        listingImage: "https://cdn.example/product.jpg",
        otherUserAvatar: "https://cdn.example/user.jpg",
      }),
      "https://cdn.example/user.jpg",
    );
  });

  it("keeps Message System flexa mark", () => {
    assert.equal(
      conversationHeaderAvatarUrl({
        conversationType: "system_notifications",
        otherUserAvatar: null,
      }),
      "/flexa-logo-v2.png",
    );
  });
});

describe("conversationHeaderTitle", () => {
  it("prefers Extase barberia over owner personal name", () => {
    assert.equal(
      conversationHeaderTitle({
        conversationType: "beauty",
        beautyBusinessId: 1,
        listingTitle: "Extase barberia",
        sourceLabel: "From Séduire Beauty",
        otherUserName: "Franklein Brown",
      }),
      "Extase barberia",
    );
  });

  it("keeps peer name when title is only the source label", () => {
    assert.equal(
      conversationHeaderTitle({
        conversationType: "beauty",
        listingTitle: "From Séduire Beauty",
        sourceLabel: "From Séduire Beauty",
        otherUserName: "Franklein Brown",
      }),
      "Franklein Brown",
    );
  });
});

describe("isModuleScopedConversation", () => {
  it("detects module ids without conversationType", () => {
    assert.equal(isModuleScopedConversation({ servicesBusinessId: 9 }), true);
    assert.equal(isModuleScopedConversation({ listingImage: "x" }), false);
  });
});
