import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DIGITAL_SERVICES_CARD_KIND,
  DIGITAL_SERVICES_CARD_MESSAGE_TYPE,
  buildDigitalServicesCardPayload,
  digitalServicesCardClientMessageId,
  parseDigitalServicesCard,
  serializeDigitalServicesCard,
} from "../lib/digitalServicesChatCard";

const here = path.dirname(fileURLToPath(import.meta.url));
const routes = readFileSync(path.join(here, "../routes/digitalServices.ts"), "utf8");

describe("digital services conversations", () => {
  it("builds gig chat cards", () => {
    const card = buildDigitalServicesCardPayload({
      sellerId: 9,
      listingId: 44,
      title: "Logo design",
      price: 25,
      currency: "USD",
      sellerName: "Maya",
    });
    expect(card.kind).toBe(DIGITAL_SERVICES_CARD_KIND);
    expect(serializeDigitalServicesCard(card)).toContain('"listingId":44');
    expect(parseDigitalServicesCard(serializeDigitalServicesCard(card))).toEqual(card);
    expect(digitalServicesCardClientMessageId(9, 44)).toBe("digital-services-card-9-44");
    expect(DIGITAL_SERVICES_CARD_MESSAGE_TYPE).toBe("digital_services_card");
  });

  it("exposes digital conversation route", () => {
    expect(routes).toMatch(/\/services\/digital\/conversations/);
    expect(routes).toMatch(/services_digital/);
    expect(routes).toMatch(/Cannot message yourself/);
  });
});
