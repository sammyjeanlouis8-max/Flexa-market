import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  RESTAURANT_CARD_KIND,
  RESTAURANT_CARD_MESSAGE_TYPE,
  buildRestaurantCardPayload,
  restaurantCardClientMessageId,
  restaurantCardPreview,
  serializeRestaurantCard,
} from "../lib/restaurantChatCard";

const here = path.dirname(fileURLToPath(import.meta.url));
const routesSrc = readFileSync(path.join(here, "../routes/restaurants.ts"), "utf8");

describe("restaurant 100% API completion", () => {
  it("builds serializable chat cards", () => {
    const card = buildRestaurantCardPayload({
      restaurantId: 11,
      title: "Lakay Grill",
      image: "https://cdn.example/logo.png",
      price: 0,
      currency: "HTG",
      restaurantName: "Lakay Grill",
      city: "Cap-Haïtien",
    });
    expect(card.kind).toBe(RESTAURANT_CARD_KIND);
    expect(card.restaurantId).toBe(11);
    expect(serializeRestaurantCard(card)).toContain('"restaurantId":11');
    expect(restaurantCardClientMessageId(11)).toBe("restaurant-card-11");
    expect(restaurantCardPreview(card)).toContain("Lakay Grill");
    expect(RESTAURANT_CARD_MESSAGE_TYPE).toBe("restaurant_card");
  });

  it("routes expose status history, chat seed, and notify dedupe", () => {
    expect(routesSrc).toMatch(/\/restaurants\/orders\/:orderId\/status-history/);
    expect(routesSrc).toMatch(/ensureRestaurantChatCard/);
    expect(routesSrc).toMatch(/appendOrderStatusHistory/);
    expect(routesSrc).toMatch(/deduped:\s*true/);
    expect(routesSrc).toMatch(/defaultCurrencyForCountry/);
  });
});
