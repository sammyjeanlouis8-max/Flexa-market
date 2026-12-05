/**
 * Official Message System (system_notifications) avatar — Flexa Market logo.
 * API may return a web-relative path like `/flexa-logo-v2.png` which does not
 * load in React Native Image; always prefer the bundled asset on native.
 */
import type { ImageSourcePropType } from "react-native";
import { resolveMediaUrl } from "@/lib/mediaUrl";

export const MESSAGE_SYSTEM_NAME = "Message System";
export const MESSAGE_SYSTEM_SUBTITLE = "Automated messages";
export const MESSAGE_SYSTEM_AVATAR_PATH = "/flexa-logo-v2.png";

// Bundled brand mark used in AppHeader / drawer.
export const FLEXA_MARKET_LOGO: ImageSourcePropType = require("../assets/images/flexa-logo-v2.png");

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

/** Source for expo-image / RN Image — local logo for Message System, else remote URI. */
export function resolveChatAvatarSource(input: {
  conversationType?: string | null;
  otherUserName?: string | null;
  otherUserAvatar?: string | null;
  title?: string | null;
}): ImageSourcePropType | null {
  if (isMessageSystemConversation(input)) return FLEXA_MARKET_LOGO;
  const raw = input.otherUserAvatar;
  if (!raw) return null;
  if (/flexa-logo/i.test(raw) || raw === MESSAGE_SYSTEM_AVATAR_PATH) {
    return FLEXA_MARKET_LOGO;
  }
  const uri = resolveMediaUrl(raw) || (/^https?:\/\//i.test(raw) ? raw : null);
  return uri ? { uri } : null;
}
