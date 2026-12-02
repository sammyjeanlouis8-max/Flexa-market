import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("messages inbox — Flexa Services labeling", () => {
  const messages = readFileSync(resolve(__dirname, "../routes/messages.ts"), "utf8");
  const card = readFileSync(resolve(__dirname, "../lib/servicesChatCard.ts"), "utf8");

  it("never falls back to Deleted listing for services conversations", () => {
    expect(messages).toContain("servicesBusinessesTable");
    expect(messages).toContain('conversationType === "services"');
    expect(messages).toContain("SERVICES_INBOX_LABEL");
    expect(messages).toContain("servicesBusinessId");
    // Services branch must appear before Deleted listing fallback.
    const servicesIdx = messages.indexOf('conversationType === "services"');
    const deletedIdx = messages.indexOf('"Deleted listing"');
    expect(servicesIdx).toBeGreaterThan(-1);
    expect(deletedIdx).toBeGreaterThan(servicesIdx);
  });

  it("defines the exact From Flexa Services label and card payload", () => {
    expect(card).toContain('export const SERVICES_INBOX_LABEL = "From Flexa Services"');
    expect(card).toContain('SERVICES_CARD_MESSAGE_TYPE = "services_card"');
    expect(card).toContain("services_offering_card");
  });
});
