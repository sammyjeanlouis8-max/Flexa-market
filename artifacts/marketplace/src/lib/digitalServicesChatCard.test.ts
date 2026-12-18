import { describe, expect, it } from "vitest";
import {
  DIGITAL_SERVICES_CARD_KIND,
  DIGITAL_SERVICES_CARD_MESSAGE_TYPE,
  digitalServicesCardHref,
  formatDigitalServicesCardPrice,
  parseDigitalServicesCard,
} from "./digitalServicesChatCard";

describe("digitalServicesChatCard", () => {
  it("parses a valid digital service card", () => {
    const payload = {
      v: 1 as const,
      kind: DIGITAL_SERVICES_CARD_KIND,
      listingId: 2,
      sellerId: 2,
      title: "Développement professionnel de sites web et applications mobiles",
      image: "https://flexamarket.com/api/storage/wasabi-image?key=x.jpeg",
      sellerName: "Chelot goat",
      price: 25,
      currency: "USD",
    };
    expect(parseDigitalServicesCard(JSON.stringify(payload))).toEqual(payload);
  });

  it("rejects wrong kind / invalid seller", () => {
    expect(
      parseDigitalServicesCard(JSON.stringify({ kind: "other", sellerId: 1, title: "x" })),
    ).toBeNull();
    expect(
      parseDigitalServicesCard(
        JSON.stringify({ kind: DIGITAL_SERVICES_CARD_KIND, sellerId: 0, title: "x" }),
      ),
    ).toBeNull();
    expect(parseDigitalServicesCard("not-json")).toBeNull();
  });

  it("formats href and price", () => {
    expect(DIGITAL_SERVICES_CARD_MESSAGE_TYPE).toBe("digital_services_card");
    expect(
      digitalServicesCardHref({
        v: 1,
        kind: DIGITAL_SERVICES_CARD_KIND,
        listingId: 44,
        sellerId: 9,
        title: "Logo",
        image: null,
        sellerName: null,
        price: 25,
        currency: "USD",
      }),
    ).toBe("/services/digital/44");
    expect(
      digitalServicesCardHref({
        v: 1,
        kind: DIGITAL_SERVICES_CARD_KIND,
        listingId: null,
        sellerId: 9,
        title: "Pro",
        image: null,
        sellerName: null,
        price: null,
        currency: null,
      }),
    ).toBe("/services/provider/9");
    expect(formatDigitalServicesCardPrice(25, "USD")).toMatch(/25/);
  });
});
