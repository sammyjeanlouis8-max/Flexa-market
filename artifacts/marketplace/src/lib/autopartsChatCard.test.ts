import { describe, expect, it } from "vitest";
import {
  AUTOPARTS_CARD_MESSAGE_TYPE,
  AUTOPARTS_SOURCE_LABEL_EN,
  parseAutopartsCard,
} from "./autopartsChatCard";

describe("marketplace autoparts chat card", () => {
  it("parses durable Auto Parts product cards", () => {
    const raw = JSON.stringify({
      v: 1,
      kind: "autoparts_product_card",
      listingId: 9,
      storeId: 3,
      title: "Oil filter",
      image: "https://cdn.example/oil.jpg",
      price: 12.5,
      currency: "USD",
      brand: "Mann",
      oem: "W712",
      condition: "new",
      storeName: "Flexa Parts Shop",
    });
    const card = parseAutopartsCard(raw);
    expect(AUTOPARTS_CARD_MESSAGE_TYPE).toBe("autoparts_card");
    expect(AUTOPARTS_SOURCE_LABEL_EN).toBe("From Auto Parts");
    expect(card?.listingId).toBe(9);
    expect(card?.oem).toBe("W712");
    expect(card?.storeName).toBe("Flexa Parts Shop");
  });

  it("rejects non-autoparts payloads", () => {
    expect(parseAutopartsCard('{"kind":"wholesale_product_card","productId":1}')).toBeNull();
    expect(parseAutopartsCard("plain text")).toBeNull();
  });
});
