import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BEAUTY_CARD_KIND,
  BEAUTY_CARD_MESSAGE_TYPE,
  BEAUTY_SOURCE_LABEL,
  buildBeautyCardPayload,
  parseBeautyCard,
  serializeBeautyCard,
} from "../lib/beautyChatCard";

describe("beauty messaging metadata", () => {
  const messages = readFileSync(resolve(__dirname, "../routes/messages.ts"), "utf8");
  const beauty = readFileSync(resolve(__dirname, "../routes/beauty.ts"), "utf8");
  const bookMobile = readFileSync(
    resolve(__dirname, "../../../mobile/app/beauty/book.tsx"),
    "utf8",
  );
  const profileMobile = readFileSync(
    resolve(__dirname, "../../../mobile/app/beauty/[id].tsx"),
    "utf8",
  );

  it("serializes From Séduire Beauty ahead of Deleted listing fallback", () => {
    expect(messages).toContain("beautyBusinessesTable");
    expect(messages).toContain('conversationType === "beauty"');
    expect(messages).toContain("beautyBusinessId");
    expect(messages).toContain("resolveConversationInboxTitle");
    expect(messages).toContain("isBeauty");
    expect(messages).toContain("beautyName:");
    // Module inbox titles come from resolveConversationInboxTitle — never Deleted listing.
    expect(messages).not.toContain('"Deleted listing"');
    expect(BEAUTY_SOURCE_LABEL).toBe("From Séduire Beauty");
  });

  it("seeds deduped beauty service reference cards from POST /beauty/conversations", () => {
    expect(beauty).toContain('"/beauty/conversations"');
    expect(beauty).toContain("BEAUTY_CARD_MESSAGE_TYPE");
    expect(beauty).toContain("beautyCardClientMessageId");
    expect(beauty).toContain("Cannot message your own business");
    expect(beauty).toContain("beauty_conversation_links");
  });

  it("round-trips beauty service card payloads", () => {
    const payload = buildBeautyCardPayload({
      serviceId: 42,
      businessId: 7,
      title: "Gel manicure",
      image: "https://cdn.example/service.jpg",
      businessName: "Rose Studio",
      professionalName: "Ana",
      priceMinor: 4500,
      currency: "USD",
      durationMinutes: 60,
    });
    expect(payload.kind).toBe(BEAUTY_CARD_KIND);
    expect(payload.priceMinor).toBe(4500);
    const parsed = parseBeautyCard(serializeBeautyCard(payload));
    expect(parsed?.serviceId).toBe(42);
    expect(parsed?.businessName).toBe("Rose Studio");
    expect(BEAUTY_CARD_MESSAGE_TYPE).toBe("beauty_card");
    expect(BEAUTY_SOURCE_LABEL).toBe("From Séduire Beauty");
  });

  it("native book flow presents payment before success redirect", () => {
    expect(bookMobile).toContain("presentBeautyPayment");
    expect(bookMobile).toContain("clientSecret");
    expect(bookMobile).not.toMatch(/setMsg\(t\("beauty_bookedSuccess"\)\);\s*setTimeout\(\(\) => \{\s*router\.replace\("\/beauty\/my-appointments"/);
    expect(bookMobile).toContain("BOOKING_HORIZON_DAYS");
    expect(bookMobile).toContain("retryPayment");
  });

  it("native business profile exposes Call and Message actions", () => {
    expect(profileMobile).toContain("onCall");
    expect(profileMobile).toContain("onMessage");
    expect(profileMobile).toContain("startBeautyConversation");
    expect(profileMobile).toContain("Linking.openURL");
    expect(profileMobile).toContain("fetchBeautyPortfolio");
  });

  it("selected beauty model/serviceId is passed into chat from profile + book", () => {
    expect(profileMobile).toContain("selectedServiceId");
    expect(profileMobile).toContain("resolvedServiceId");
    expect(profileMobile).toContain("beauty-model-message-");
    expect(profileMobile).toContain("beauty-service-message-");
    expect(bookMobile).toContain("startBeautyConversation");
    expect(bookMobile).toContain("beauty-book-message-model");
    expect(bookMobile).toContain("serviceId: selectedService.id");
  });
});
