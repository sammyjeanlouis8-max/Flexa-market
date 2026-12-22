import { describe, expect, it, vi } from "vitest";
import { acknowledgeReservation, getRestaurantCart, upsertCartLine, setCartMeta, cartLineKey, cartTotals, reservationRequest, type RestaurantCartLine, type RestaurantCartState } from "./restaurantCart";

const now: RestaurantCartLine = { mode:"order", dailyMenuItemId:1, name:"A", currency:"USD", price:12, quantity:1 };
const later: RestaurantCartLine = { ...now, mode:"reserve", dailyMenuItemId:2, price:15,
  reservationDate:"2026-12-22", availableFrom:"11:00", optionIds:[4,6], notes:"No salt" };
const cart: RestaurantCartState = { restaurantId:1, restaurantName:"A", fulfillment:"delivery",
  deliveryAddress:"Delmas 33", specialInstructions:"Call first", lines:[later,now], updatedAt:"" };

describe("restaurant payment and reservation lines", () => {
  it("keeps reservations out of the amount due and the free-delivery threshold", () => {
    expect(cartTotals(cart)).toMatchObject({total:12,itemCount:2});
    expect(cartTotals(cart,3,{freeDeliveryMin:20})).toMatchObject({total:15,subtotal:12,deliveryFee:3});
    expect(cartTotals({...cart,lines:[later]},3)).toMatchObject({total:0,deliveryFee:0,itemCount:1});
  });
  it("carries the selected options, timing, address and both kinds of notes without prices", () => {
    expect(reservationRequest(cart,later)).toEqual({
      dailyMenuItemId:2, quantity:1, reservationDate:"2026-12-22", reservationTime:"11:00",
      fulfillment:"delivery", deliveryAddress:"Delmas 33", optionIds:[4,6], notes:"No salt",
      specialInstructions:"Call first",
    });
    expect(reservationRequest({...cart,fulfillment:"pickup"},later).deliveryAddress).toBeUndefined();
  });
  it("separates notes and choices but treats reordered option IDs as the same selection", () => {
    expect(cartLineKey(later)).not.toBe(cartLineKey({...later,notes:"Extra salt"}));
    expect(cartLineKey(later)).not.toBe(cartLineKey({...later,optionIds:[5]}));
    expect(cartLineKey(later)).toBe(cartLineKey({...later,optionIds:[6,4]}));
  });
});

it("keeps only unsent requests and immediate orders after partial success", () => {
  const storage = new Map<string,string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (k:string) => storage.get(k) ?? null,
    setItem: (k:string, v:string) => storage.set(k,v),
    removeItem: (k:string) => storage.delete(k),
  });
  try {
    const restaurant = {id: 4, name: "Kitchen"};
    const nextLine = {...later, notes:"Extra sauce"};
    upsertCartLine(restaurant,now);
    upsertCartLine(restaurant,later);
    const original = upsertCartLine(restaurant,nextLine);
    expect(acknowledgeReservation(original,now)).toBeUndefined();
    const remaining = acknowledgeReservation(original,later)!;
    expect(getRestaurantCart()?.lines).toEqual([now,nextLine]);
    expect(acknowledgeReservation(original,nextLine)).toBeUndefined();
    setCartMeta({specialInstructions:"Changed"});
    expect(acknowledgeReservation(remaining,nextLine)).toBeUndefined();
    expect(getRestaurantCart()?.specialInstructions).toBe("Changed");
    acknowledgeReservation(getRestaurantCart()!,nextLine);
    expect(getRestaurantCart()?.lines).toEqual([now]);
  } finally {
    vi.unstubAllGlobals();
  }
});
