import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("messages inbox — Flexa Services labeling", () => {
  const messages = readFileSync(resolve(__dirname, "../routes/messages.ts"), "utf8");
  const labels = readFileSync(resolve(__dirname, "../lib/conversationSourceLabels.ts"), "utf8");
  const card = readFileSync(resolve(__dirname, "../lib/servicesChatCard.ts"), "utf8");

  it("resolves services via shared conversation source labels", () => {
    expect(messages).toContain("servicesBusinessesTable");
    expect(messages).toContain("resolveConversationInboxTitle");
    expect(messages).toContain("servicesBusinessId");
    expect(labels).toContain('services: "From Flexa Services"');
    expect(labels).toContain('if (t === "services")');
    // Must not fall back to Deleted listing for module chats.
    expect(messages).not.toContain('"Deleted listing"');
  });

  it("defines the exact From Flexa Services label and card payload", () => {
    expect(card).toContain('export const SERVICES_INBOX_LABEL = "From Flexa Services"');
    expect(card).toContain('SERVICES_CARD_MESSAGE_TYPE = "services_card"');
    expect(card).toContain("services_offering_card");
  });
});
