// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getRestaurantCart, upsertCartLine, type RestaurantCartLine } from "@/lib/restaurantCart";
import { DishDetail } from "./DishDetail";
import Checkout from "./Checkout";

const api = vi.hoisted(() => ({
  placeRestaurantOrder: vi.fn(),
  createRestaurantReservation: vi.fn(),
  fetchRestaurant: vi.fn(),
  formatMoney: (amount: number, currency: string) => amount + " " + currency,
}));
vi.mock("@/lib/restaurantApi", () => api);
vi.mock("@/contexts/auth", () => ({useAuth: () => ({user:{id:10,country:"HT"}})}));
vi.mock("@/lib/stripeBrowser", () => ({fetchStripeConfig: async () => ({publishableKey:"fixture"})}));
vi.mock("react-i18next", () => ({useTranslation: () => ({t: (key: string) => key})}));
vi.mock("wouter", () => ({ Link: "a", useLocation: () => ["",vi.fn()] }));
vi.mock("@/components/restaurant/RestaurantPageGate", () => ({
  RestaurantPageGate: ({children}: {children:ReactNode}) => children,
}));
vi.mock("@/components/restaurant/RestaurantShell", () => ({
  RestaurantShell: ({children}: {children:ReactNode}) => children,
  RestaurantNotice: "aside", RestaurantEmpty: "div",
}));
vi.mock("@/components/restaurant/RestaurantStripePay", () => ({
  RestaurantStripePay: ({onPaid}: {onPaid:()=>void}) => <button onClick={onPaid}>fixture-paid</button>,
}));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  sessionStorage.clear();
  vi.resetAllMocks();
  api.fetchRestaurant.mockResolvedValue({id:8, country:"HT", fulfillment:"pickup"});
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function click(label:string) {
  const button = Array.from(host.querySelectorAll("button")).find(
    b=>b.getAttribute("aria-label") === label || b.textContent?.includes(label),
  );
  expect(button, label).toBeDefined();
  expect(button!.disabled).toBe(false);
  await act(async () => button!.click());
}

it("opens the requested restaurant photo, supports swipes and closes directly", async () => {
  const close = vi.fn();
  Object.defineProperty(HTMLDialogElement.prototype,"showModal",{value:vi.fn(), configurable:true});
  Object.defineProperty(HTMLDialogElement.prototype,"close",{value:vi.fn(), configurable:true});
  Object.defineProperty(HTMLElement.prototype,"scrollIntoView",{value:vi.fn(), configurable:true});
  await act(async () => root.render(
    <DishDetail restaurant="Kitchen" galleryPhotos={["a.jpg","b.jpg","c.jpg"]} initialIndex={1} close={close}/>,
  ));
  const photo = () => host.querySelector("img")!.getAttribute("src");
  expect(photo()).toBe("b.jpg");
  await click("restaurant.dishNext");
  expect(photo()).toBe("c.jpg");
  const target = host.querySelector("img")!;
  await act(async () => {
    const start = Object.assign(new Event("touchstart",{bubbles:true}), {touches:[{clientX:230,clientY:30}]});
    const end = Object.assign(new Event("touchend",{bubbles:true}), {changedTouches:[{clientX:40,clientY:35}]});
    target.dispatchEvent(start);
    target.dispatchEvent(end);
  });
  expect(photo()).toBe("a.jpg");
  await click("restaurant.dishClose");
  expect(close).toHaveBeenCalledTimes(1);
});

it("keeps paid items until confirmation and retries only the missing reservation", async () => {
  const restaurant = {id:8,name:"Test"};
  const line: RestaurantCartLine = {
    name:"Meal",dailyMenuItemId:1,mode:"order",quantity:1,price:130,currency:"HTG",
  };
  upsertCartLine(restaurant,line);
  upsertCartLine(restaurant,{...line,mode:"reserve",dailyMenuItemId:2});
  upsertCartLine(restaurant,{...line,mode:"reserve",dailyMenuItemId:3});
  api.createRestaurantReservation.mockResolvedValueOnce({id:20}).mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce({id:21});
  api.placeRestaurantOrder.mockResolvedValue({
    order:{id:4,currency:"HTG",stripeChargeCurrency:"USD",stripeChargeMinor:100},
    payment:{clientSecret:"fixture"},
  });
  await act(async () => root.render(<Checkout/>));
  await click("restaurant.placeOrder");
  expect(host.textContent).toContain("offline");
  expect(getRestaurantCart()?.lines.map(l=>l.dailyMenuItemId)).toEqual([1,3]);
  expect(api.placeRestaurantOrder).not.toHaveBeenCalled();
  await click("restaurant.placeOrder");
  expect(api.createRestaurantReservation.mock.calls.map(c=>c[1].dailyMenuItemId)).toEqual([2,3,3]);
  expect(api.placeRestaurantOrder).toHaveBeenCalledWith(8,expect.objectContaining({
    expectedTotal:130,expectedCurrency:"HTG",items:[expect.objectContaining({dailyMenuItemId:1})],
  }));
  expect(host.textContent).toContain("restaurant.cardCharge");
  expect(host.textContent).toContain("1 USD");
  expect(getRestaurantCart()?.lines).toEqual([line]);
  await click("fixture-paid");
  expect(getRestaurantCart()).toBeNull();
  expect(host.textContent).toContain("restaurant.paymentReceived");
});

it("withholds unverified totals and restores checkout on retry without losing quantities", async () => {
  upsertCartLine({id:8,name:"Test"}, {
    name:"Meal",dailyMenuItemId:1,mode:"order",quantity:2,price:130,currency:"HTG",
  });
  api.fetchRestaurant.mockRejectedValueOnce(Error("offline"));
  const before = getRestaurantCart();
  await act(async () => root.render(<Checkout/>));
  expect(host.textContent).not.toContain("restaurant.placeOrder");
  expect(host.textContent).not.toContain("260 HTG");
  await click("restaurant.retryLoad");
  expect(api.fetchRestaurant).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain("260 HTG");
  expect(getRestaurantCart()?.lines).toEqual(before?.lines);
  expect(api.placeRestaurantOrder).not.toHaveBeenCalled();
});
