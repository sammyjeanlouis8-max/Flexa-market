/**
 * Cross-module conversation source labels (English canonical; clients may translate).
 * Marketplace listing conversations keep participant-name presentation — no source label.
 */

export type ConversationSourceType =
  | "listing"
  | "wholesale"
  | "auto-parts"
  | "autoparts"
  | "services"
  | "digital-services"
  | "beauty"
  | "restaurant"
  | "agent_recharge"
  | "system_notifications"
  | string
  | null
  | undefined;

/** Exact English labels required by product. */
export const CONVERSATION_SOURCE_LABELS_EN = {
  wholesale: "From Flexa Wholesale",
  "auto-parts": "From Auto Parts",
  autoparts: "From Auto Parts",
  services: "From Flexa Services",
  beauty: "From Séduire Beauty",
  restaurant: "From Flexa Restaurant",
  "digital-services": "From Digital Services",
} as const;

export function conversationSourceLabelEn(
  conversationType: ConversationSourceType,
): string | null {
  const t = String(conversationType || "").toLowerCase();
  if (t === "wholesale") return CONVERSATION_SOURCE_LABELS_EN.wholesale;
  if (t === "auto-parts" || t === "autoparts") return CONVERSATION_SOURCE_LABELS_EN["auto-parts"];
  if (t === "services") return CONVERSATION_SOURCE_LABELS_EN.services;
  if (t === "beauty") return CONVERSATION_SOURCE_LABELS_EN.beauty;
  if (t === "restaurant") return CONVERSATION_SOURCE_LABELS_EN.restaurant;
  if (t === "digital-services" || t === "digital" || t === "services_digital") {
    return CONVERSATION_SOURCE_LABELS_EN["digital-services"];
  }
  return null;
}

export function resolveConversationInboxTitle(opts: {
  conversationType: ConversationSourceType;
  listingTitle?: string | null;
  restaurantName?: string | null;
  beautyName?: string | null;
  servicesName?: string | null;
  digitalTitle?: string | null;
  autopartsTitle?: string | null;
}): { title: string; sourceLabel: string | null } {
  const t = String(opts.conversationType || "listing").toLowerCase();
  if (t === "agent_recharge") {
    return { title: "Agent Recharge", sourceLabel: null };
  }
  if (t === "system_notifications") {
    return { title: "Message System", sourceLabel: null };
  }
  const sourceLabel = conversationSourceLabelEn(t);
  if (t === "wholesale") {
    return { title: CONVERSATION_SOURCE_LABELS_EN.wholesale, sourceLabel };
  }
  if (t === "restaurant") {
    return {
      title: opts.restaurantName?.trim() || CONVERSATION_SOURCE_LABELS_EN.restaurant,
      sourceLabel,
    };
  }
  if (t === "beauty") {
    return {
      title: opts.beautyName?.trim() || CONVERSATION_SOURCE_LABELS_EN.beauty,
      sourceLabel,
    };
  }
  if (t === "services") {
    return {
      title: opts.servicesName?.trim() || CONVERSATION_SOURCE_LABELS_EN.services,
      sourceLabel,
    };
  }
  if (t === "digital-services" || t === "digital" || t === "services_digital") {
    return {
      title: opts.digitalTitle?.trim() || CONVERSATION_SOURCE_LABELS_EN["digital-services"],
      sourceLabel,
    };
  }
  if (t === "auto-parts" || t === "autoparts") {
    return {
      title: opts.autopartsTitle?.trim() || CONVERSATION_SOURCE_LABELS_EN["auto-parts"],
      sourceLabel,
    };
  }
  // Normal marketplace — participant/listing title, no module source label.
  return {
    title: opts.listingTitle?.trim() || "Conversation",
    sourceLabel: null,
  };
}
