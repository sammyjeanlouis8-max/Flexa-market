import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  DIGITAL_SERVICES_CARD_KIND,
  digitalServicesCardHref,
  parseDigitalServicesCard,
} from "../../../marketplace/src/lib/digitalServicesChatCard";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("digital services chat + package UI", () => {
  it("MessageThread renders digital_service_card instead of raw JSON", () => {
    const thread = read("marketplace/src/pages/messages/MessageThread.tsx");
    expect(thread).toMatch(/const digitalServicesCard = parseDigitalServicesCard\(msg\.content\)/);
    expect(thread).toMatch(/data-testid="digital-service-card"/);
    expect(thread.indexOf("const digitalPayment = parseDigitalPaymentMessage")).toBeGreaterThan(-1);
    expect(thread.indexOf("const digitalPayment = parseDigitalPaymentMessage")).toBeLessThan(thread.indexOf("const digitalServicesCard = parseDigitalServicesCard"));
    expect(parseDigitalServicesCard("Hello")).toBeNull();
    expect(parseDigitalServicesCard(JSON.stringify({kind: "digital_payment_request", sellerId: 2}))).toBeNull();
  });

  it("DigitalServiceDetail avoids Basic: Basic package titles and pluralizes day", () => {
    const detail = read("marketplace/src/pages/services/digital/DigitalServiceDetail.tsx");
    expect(detail).not.toMatch(/\{pkg\.tier\}:\s*\{pkg\.title\}/);
    expect(detail).toMatch(/data-testid="digital-package-tiers"/);
    expect(detail).toMatch(/pkg\.tier \|\| "Package"/);
    expect(detail).not.toMatch(/pkg\.title/);
    expect(detail).toMatch(/services\.day/);
    expect(detail).toMatch(/deliveryDays === 1/);
  });

  it("marketplace parser renders the broken chat JSON from production", () => {
    const raw =
      '{"v":1,"kind":"digital_service_card","listingId":2,"sellerId":2,"title":"Développement professionnel de sites web et applications mobiles","image":"https://flexamarket.com/api/storage/wasabi-image?key=uploads%2Fimages%2Fc66dd90c-a89a-42f7-9957-736dadc3f42e.jpeg","sellerName":"Chelot goat","price":25,"currency":"USD"}';
    const card = parseDigitalServicesCard(raw);
    expect(card?.kind).toBe(DIGITAL_SERVICES_CARD_KIND);
    expect(card?.listingId).toBe(2);
    expect(card?.price).toBe(25);
    expect(digitalServicesCardHref(card!)).toBe("/services/digital/2");
  });
});
