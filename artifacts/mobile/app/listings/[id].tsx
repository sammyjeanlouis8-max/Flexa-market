/**
 * Web-compatible alias: /listings/:id → same PDP as /listing/:id
 * Prevents Expo Router "This screen doesn't exist" for web-style deep links.
 */
export { default } from "../listing/[id]";
