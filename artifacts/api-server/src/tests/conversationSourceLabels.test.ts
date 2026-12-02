import { describe, expect, it } from "vitest";
import {
  CONVERSATION_SOURCE_LABELS_EN,
  conversationSourceLabelEn,
  resolveConversationInboxTitle,
} from "../lib/conversationSourceLabels";

describe("conversation source labels", () => {
  it("returns exact English module labels", () => {
    expect(conversationSourceLabelEn("wholesale")).toBe("From Flexa Wholesale");
    expect(conversationSourceLabelEn("auto-parts")).toBe("From Auto Parts");
    expect(conversationSourceLabelEn("autoparts")).toBe("From Auto Parts");
    expect(conversationSourceLabelEn("services")).toBe("From Flexa Services");
    expect(conversationSourceLabelEn("beauty")).toBe("From Séduire Beauty");
    expect(conversationSourceLabelEn("restaurant")).toBe("From Flexa Restaurant");
    expect(conversationSourceLabelEn("digital-services")).toBe("From Digital Services");
    expect(conversationSourceLabelEn("listing")).toBeNull();
  });

  it("does not label normal marketplace conversations as deleted", () => {
    const inbox = resolveConversationInboxTitle({
      conversationType: "listing",
      listingTitle: "iPhone 13",
    });
    expect(inbox.title).toBe("iPhone 13");
    expect(inbox.sourceLabel).toBeNull();
  });

  it("labels beauty/services without Deleted listing fallback", () => {
    expect(
      resolveConversationInboxTitle({ conversationType: "beauty" }).title,
    ).toBe(CONVERSATION_SOURCE_LABELS_EN.beauty);
    expect(
      resolveConversationInboxTitle({
        conversationType: "services",
        servicesName: "Plumber Pro",
      }).title,
    ).toBe("Plumber Pro");
    expect(
      resolveConversationInboxTitle({ conversationType: "services" }).sourceLabel,
    ).toBe("From Flexa Services");
  });
});
