import { describe, expect, it } from "vitest";
import {
  AUTOPARTS_CARD_MESSAGE_TYPE,
  AUTOPARTS_SOURCE_LABEL_EN,
  autopartsCardClientMessageId,
  autopartsCardPreview,
  autopartsSourceLabel,
  buildAutopartsCardPayload,
  serializeAutopartsCard,
} from "../lib/autopartsChatCard";

describe("autoparts chat card helpers", () => {
  it("builds durable Auto Parts card content for Market chat", () => {
    const payload = buildAutopartsCardPayload({
      listingId: 42,
      storeId: 7,
      title: "Brake pads front",
      image: "https://cdn.example/pads.jpg",
      price: 49.99,
      currency: "USD",
      brand: "Bosch",
      oem: "BP1234",
      condition: "new",
      storeName: "Port-au-Prince Auto",
    });
    expect(AUTOPARTS_CARD_MESSAGE_TYPE).toBe("autoparts_card");
    expect(autopartsCardClientMessageId(42)).toBe("autoparts-card-42");
    expect(autopartsCardPreview(payload)).toContain("Brake pads front");
    const raw = serializeAutopartsCard(payload);
    const parsed = JSON.parse(raw);
    expect(parsed.kind).toBe("autoparts_product_card");
    expect(parsed.listingId).toBe(42);
    expect(parsed.oem).toBe("BP1234");
    expect(parsed.storeName).toBe("Port-au-Prince Auto");
  });

  it("exposes canonical From Auto Parts label with translations", () => {
    expect(AUTOPARTS_SOURCE_LABEL_EN).toBe("From Auto Parts");
    expect(autopartsSourceLabel("en")).toBe("From Auto Parts");
    expect(autopartsSourceLabel("fr")).toBe("Depuis Auto Parts");
    expect(autopartsSourceLabel("ht")).toBe("Soti nan Auto Parts");
    expect(autopartsSourceLabel("es")).toBe("Desde Auto Parts");
  });
});
