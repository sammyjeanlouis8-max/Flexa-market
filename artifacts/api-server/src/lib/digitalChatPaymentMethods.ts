import { isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";
import { isHaitiCountry } from "./wholesalePaymentMethods";

export type DigitalChatPaymentMethod = "stripe" | "fm_card";

/** FM Card is a USD wallet. Use stored account countries for BOTH parties.
 * Missing/unknown countries fail closed. Mobile browser Safari/Chrome is web;
 * the installed app and its embedded WebView are not. */
export function digitalChatPaymentMethods(input: {
  userAgent?: string;
  clientCountry?: string | null;
  providerCountry?: string | null;
  currency: string;
}): DigitalChatPaymentMethod[] {
  const allowed: DigitalChatPaymentMethod[] = ["stripe"];
  if (!isStoreNativeApp(input.userAgent) &&
      isHaitiCountry(input.clientCountry) && isHaitiCountry(input.providerCountry) &&
      input.currency.toUpperCase() === "USD") allowed.push("fm_card");
  return allowed;
}

export function parseDigitalChatPaymentMethod(value: unknown): DigitalChatPaymentMethod | null {
  return value == null || value === "stripe" ? "stripe" : value === "fm_card" ? "fm_card" : null;
}
