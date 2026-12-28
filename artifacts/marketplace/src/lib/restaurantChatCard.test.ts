import { describe, expect, it } from "vitest";
import {
  RESTAURANT_CARD_KIND,
  formatRestaurantCardPrice,
  parseRestaurantCard,
  restaurantCardClientMessageId,
} from "./restaurantChatCard";

describe("restaurantChatCard", () => {
  it("parses a valid restaurant product card", () => {
    const payload = {
      v: 1 as const,
      kind: RESTAURANT_CARD_KIND,
      restaurantId: 42,
      dishId: 7,
      title: "Griyo plate",
      image: "https://cdn.example/g.jpg",
      price: 12.5,
      currency: "HTG",
      restaurantName: "Chez Marie",
      city: "Port-au-Prince",
    };
    expect(parseRestaurantCard(JSON.stringify(payload))).toEqual(payload);
  });

  it("rejects wrong kind / invalid id", () => {
    expect(parseRestaurantCard(JSON.stringify({ kind: "other", restaurantId: 1 }))).toBeNull();
    expect(
      parseRestaurantCard(
        JSON.stringify({ kind: RESTAURANT_CARD_KIND, restaurantId: 0, title: "x" }),
      ),
    ).toBeNull();
    expect(parseRestaurantCard("not-json")).toBeNull();
  });

  it("formats ids and prices", () => {
    expect(restaurantCardClientMessageId(9)).toBe("restaurant-card-9");
    expect(formatRestaurantCardPrice(10, "USD")).toMatch(/10/);
  });
});
