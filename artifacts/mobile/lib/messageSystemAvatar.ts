/**
 * Official Message System (system_notifications) avatar — Flexa Market logo.
 * API may return a web-relative path like `/flexa-logo-v2.png` which does not
 * load in React Native Image; always prefer the bundled asset on native.
 *
 * Module chats (beauty / services / restaurant / autoparts / wholesale) prefer
 * the business or listing brand image (`listingImage`) over the peer avatar.
 */
import type { ImageSourcePropType } from "react-native";
import { resolveMediaUrl } from "@/lib/mediaUrl";

export const MESSAGE_SYSTEM_NAME = "Message System";
export const MESSAGE_SYSTEM_SUBTITLE = "Automated messages";
export const MESSAGE_SYSTEM_AVATAR_PATH = "/flexa-logo-v2.png";

// Bundled brand mark used in AppHeader / drawer.
export const FLEXA_MARKET_LOGO: ImageSourcePropType = require("../assets/images/flexa-logo-v2.png");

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

export function isMessageSystemConversation(input: {
  conversationType?: string | null;
  otherUserName?: string | null;
  otherUserAvatar?: string | null;
  title?: string | null;
}): boolean {
  const type = String(input.conversationType || "").toLowerCase();
  if (type === "system_notifications") return true;
  const name = String(input.otherUserName || input.title || "").trim().toLowerCase();
  if (name === "message system") return true;
  const avatar = String(input.otherUserAvatar || "");
  return /flexa-logo/i.test(avatar);
}

function isModuleScopedConversation(input: {
  conversationType?: string | null;
  beautyBusinessId?: number | null;
  servicesBusinessId?: number | null;
  restaurantId?: number | null;
  autopartsListingId?: number | null;
  autopartsStoreId?: number | null;
}): boolean {
  const type = String(input.conversationType || "").toLowerCase();
  if (MODULE_TYPES.has(type)) return true;
  return (
    input.beautyBusinessId != null
    || input.servicesBusinessId != null
    || input.restaurantId != null
    || input.autopartsListingId != null
    || input.autopartsStoreId != null
  );
}

function remoteImageSource(raw: string | null | undefined): ImageSourcePropType | null {
  if (!raw) return null;
  if (/flexa-logo/i.test(raw) || raw === MESSAGE_SYSTEM_AVATAR_PATH) {
    return FLEXA_MARKET_LOGO;
  }
  const uri = resolveMediaUrl(raw) || (/^https?:\/\//i.test(raw) ? raw : null);
  return uri ? { uri } : null;
}

/** Source for expo-image / RN Image — module logo, Message System mark, or peer avatar. */
export function resolveChatAvatarSource(input: {
  conversationType?: string | null;
  otherUserName?: string | null;
  otherUserAvatar?: string | null;
  listingImage?: string | null;
  beautyBusinessId?: number | null;
  servicesBusinessId?: number | null;
  restaurantId?: number | null;
  autopartsListingId?: number | null;
  autopartsStoreId?: number | null;
  title?: string | null;
}): ImageSourcePropType | null {
  if (isMessageSystemConversation(input)) return FLEXA_MARKET_LOGO;
  if (isModuleScopedConversation(input)) {
    const moduleLogo = remoteImageSource(input.listingImage);
    if (moduleLogo) return moduleLogo;
  }
  return remoteImageSource(input.otherUserAvatar);
}

/** Prefer business / store title for module threads when it is a real name. */
export function resolveChatHeaderTitle(input: {
  conversationType?: string | null;
  otherUserName?: string | null;
  listingTitle?: string | null;
  sourceLabel?: string | null;
  beautyBusinessId?: number | null;
  servicesBusinessId?: number | null;
  restaurantId?: number | null;
  autopartsListingId?: number | null;
  autopartsStoreId?: number | null;
  fallback?: string;
}): string {
  if (isMessageSystemConversation(input)) return MESSAGE_SYSTEM_NAME;
  const title = String(input.listingTitle || "").trim();
  const source = String(input.sourceLabel || "").trim();
  const looksLikeSourceOnly =
    !title
    || /^from\s+/i.test(title)
    || (source.length > 0 && title.toLowerCase() === source.toLowerCase());
  if (isModuleScopedConversation(input) && title && !looksLikeSourceOnly) {
    return title;
  }
  return String(input.otherUserName || input.fallback || "Chat").trim() || "Chat";
}
