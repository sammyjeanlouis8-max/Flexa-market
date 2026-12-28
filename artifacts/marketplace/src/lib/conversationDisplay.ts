/**
 * Module chats (beauty / services / restaurant / autoparts / wholesale)
 * should surface the business or listing brand mark — not the peer's
 * personal avatar (often a Flexa placeholder).
 */

const MODULE_TYPES = new Set([
  "beauty",
  "services",
  "restaurant",
  "autoparts",
  "auto-parts",
  "wholesale",
  "digital-services",
  "digital",
]);

export type ConversationDisplayFields = {
  conversationType?: string | null;
  beautyBusinessId?: number | null;
  servicesBusinessId?: number | null;
  restaurantId?: number | null;
  autopartsListingId?: number | null;
  autopartsStoreId?: number | null;
  listingImage?: string | null;
  listingTitle?: string | null;
  sourceLabel?: string | null;
  otherUserName?: string | null;
  otherUserAvatar?: string | null;
};

export function isModuleScopedConversation(conv: ConversationDisplayFields): boolean {
  const type = String(conv.conversationType || "").toLowerCase();
  if (MODULE_TYPES.has(type)) return true;
  return (
    conv.beautyBusinessId != null
    || conv.servicesBusinessId != null
    || conv.restaurantId != null
    || conv.autopartsListingId != null
    || conv.autopartsStoreId != null
  );
}

/** Prefer business / listing image for module threads; else peer avatar. */
export function conversationHeaderAvatarUrl(conv: ConversationDisplayFields): string | null {
  const type = String(conv.conversationType || "").toLowerCase();
  if (type === "system_notifications") {
    return conv.otherUserAvatar || "/flexa-logo-v2.png";
  }
  const logo = typeof conv.listingImage === "string" ? conv.listingImage.trim() : "";
  if (logo && isModuleScopedConversation(conv)) return logo;
  const peer = typeof conv.otherUserAvatar === "string" ? conv.otherUserAvatar.trim() : "";
  return peer || null;
}

/**
 * For module threads, prefer the business / store / listing title over the
 * personal account name when the title is a real name (not only "From …").
 */
export function conversationHeaderTitle(
  conv: ConversationDisplayFields,
  fallbackUserLabel = "User",
): string {
  const type = String(conv.conversationType || "").toLowerCase();
  if (type === "system_notifications") return "Message System";

  const title = (conv.listingTitle || "").trim();
  const source = (conv.sourceLabel || "").trim();
  const looksLikeSourceOnly =
    !title
    || /^from\s+/i.test(title)
    || (source.length > 0 && title.toLowerCase() === source.toLowerCase());

  if (isModuleScopedConversation(conv) && title && !looksLikeSourceOnly) {
    return title;
  }

  const name = (conv.otherUserName || "").trim();
  return name || fallbackUserLabel;
}
