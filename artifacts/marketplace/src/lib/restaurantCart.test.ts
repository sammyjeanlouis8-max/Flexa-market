import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

const store = new Map<string, string>();

(globalThis as { sessionStorage?: Storage }).sessionStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    store.set(key, value);
  },
  removeItem: (key: string) => {
    store.delete(key);
  },
  clear: () => store.clear(),
  key: () => null,
  length: 0,
};

const {
  cartConflictsWithRestaurant,
  getRestaurantCart,
  upsertCartLine,
} = await import("./restaurantCart.ts");

describe("restaurant cart", () => {
  beforeEach(() => {
    store.clear();
  });

  it("adds quantity when the same dish is added again", () => {
    const restaurant = { id: 1, name: "Bon Gou" };
    const line = {
      dailyMenuItemId: 9,
      name: "Griot",
      price: 10,
      currency: "HTG",
      quantity: 1,
      mode: "order" as const,
    };
    upsertCartLine(restaurant, line);
    upsertCartLine(restaurant, line);
    upsertCartLine(restaurant, line);
    upsertCartLine(restaurant, line);
    assert.equal(getRestaurantCart()?.lines[0]?.quantity, 4);
  });

  it("keeps an explicit cart quantity when replaceQuantity is set", () => {
    const restaurant = { id: 1, name: "Bon Gou" };
    upsertCartLine(restaurant, {
      dailyMenuItemId: 9,
      name: "Griot",
      price: 10,
      currency: "HTG",
      quantity: 3,
      mode: "order",
    });
    upsertCartLine(
      restaurant,
      {
        dailyMenuItemId: 9,
        name: "Griot",
        price: 10,
        currency: "HTG",
        quantity: 2,
        mode: "order",
      },
      { replaceQuantity: true },
    );
    assert.equal(getRestaurantCart()?.lines[0]?.quantity, 2);
  });

  it("detects a cart from another restaurant before replacing it", () => {
    upsertCartLine(
      { id: 1, name: "Bon Gou" },
      {
        dailyMenuItemId: 9,
        name: "Griot",
        price: 10,
        currency: "HTG",
        quantity: 1,
        mode: "order",
      },
    );
    assert.equal(cartConflictsWithRestaurant(2), true);
    assert.equal(cartConflictsWithRestaurant(1), false);
    assert.throws(
      () =>
        upsertCartLine(
          { id: 2, name: "Lòt restoran" },
          {
            dailyMenuItemId: 3,
            name: "Diri",
            price: 8,
            currency: "HTG",
            quantity: 1,
            mode: "order",
          },
        ),
      /CART_RESTAURANT_CONFLICT/,
    );
    assert.equal(getRestaurantCart()?.restaurantId, 1);
  });
});
