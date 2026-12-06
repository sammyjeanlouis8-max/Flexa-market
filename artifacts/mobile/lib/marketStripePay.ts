/**
 * Flexa Market online payment presenter.
 * Prefers native Stripe PaymentSheet when @stripe/stripe-react-native is linked
 * (EAS production / dev client). Falls back to hosted Checkout Session URL.
 *
 * Never pass a Checkout Session client_secret to PaymentSheet — only PaymentIntent
 * client secrets from POST /api/stripe/payment-intent (flexaModule:"market").
 */
import * as WebBrowser from "expo-web-browser";
import { getApiBase } from "./api";

export type MarketPaymentPresentResult =
  | { status: "completed" }
  | { status: "canceled" }
  | { status: "pending_verification"; message: string }
  | { status: "failed"; message: string }
  | { status: "unavailable"; message: string };

async function fetchPublishableKey(token: string, country?: string | null): Promise<string | null> {
  try {
    const qs = country ? `?country=${encodeURIComponent(country)}` : "";
    const res = await fetch(`${getApiBase()}/stripe/config${qs}`, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.publishableKey === "string" ? data.publishableKey : null;
  } catch {
    return null;
  }
}

async function presentNativePaymentSheet(input: {
  clientSecret: string;
  publishableKey: string;
  merchantDisplayName?: string;
}): Promise<MarketPaymentPresentResult | null> {
  try {
    // Dynamic require so Expo Go / web bundles still load without the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Stripe = require("@stripe/stripe-react-native") as {
      initPaymentSheet: (params: Record<string, unknown>) => Promise<{ error?: { message?: string } }>;
      presentPaymentSheet: () => Promise<{ error?: { code?: string; message?: string } }>;
      initStripe?: (params: { publishableKey: string }) => Promise<void>;
    };

    if (typeof Stripe.initStripe === "function") {
      await Stripe.initStripe({ publishableKey: input.publishableKey });
    }

    const init = await Stripe.initPaymentSheet({
      paymentIntentClientSecret: input.clientSecret,
      merchantDisplayName: input.merchantDisplayName || "Flexa Market",
      allowsDelayedPaymentMethods: false,
    });
    if (init.error) {
      return { status: "failed", message: init.error.message || "Could not initialize PaymentSheet" };
    }

    const presented = await Stripe.presentPaymentSheet();
    if (presented.error) {
      if (presented.error.code === "Canceled") return { status: "canceled" };
      return { status: "failed", message: presented.error.message || "Payment failed" };
    }
    return { status: "completed" };
  } catch {
    return null;
  }
}

export async function presentMarketPayment(input: {
  clientSecret: string;
  token: string;
  country?: string | null;
  merchantDisplayName?: string;
  /** Hosted Checkout Session URL fallback when PaymentSheet is unavailable. */
  hostedCheckoutUrl?: string | null;
  listingId?: number;
}): Promise<MarketPaymentPresentResult> {
  if (!input.clientSecret) {
    return { status: "unavailable", message: "PaymentIntent client secret missing" };
  }

  // Guard: Checkout Session secrets look like cs_…_secret_… — never feed to PaymentSheet.
  if (input.clientSecret.startsWith("cs_") || input.clientSecret.includes("_secret_cs")) {
    return {
      status: "failed",
      message: "Checkout Session client_secret cannot be used with PaymentSheet",
    };
  }

  const publishableKey = await fetchPublishableKey(input.token, input.country);
  if (publishableKey) {
    const native = await presentNativePaymentSheet({
      clientSecret: input.clientSecret,
      publishableKey,
      merchantDisplayName: input.merchantDisplayName,
    });
    if (native) return native;
  }

  if (input.hostedCheckoutUrl) {
    try {
      const result = await WebBrowser.openBrowserAsync(input.hostedCheckoutUrl, {
        enableDefaultShareMenuItem: false,
        showInRecents: true,
      });
      if (result.type === "cancel" || result.type === "dismiss") {
        return {
          status: "pending_verification",
          message:
            "Browser closed before payment confirmation. Check Orders to see if Stripe completed the charge.",
        };
      }
      return {
        status: "pending_verification",
        message: "Browser closed. Payment may still be processing — verify order status.",
      };
    } catch (e: any) {
      return { status: "failed", message: e?.message || "Could not open payment page" };
    }
  }

  const base = (process.env.EXPO_PUBLIC_WEB_ORIGIN || "https://flexamarket.com").replace(/\/$/, "");
  const url = input.listingId
    ? `${base}/listings/${input.listingId}`
    : `${base}/cart`;
  try {
    await WebBrowser.openBrowserAsync(url, {
      enableDefaultShareMenuItem: false,
      showInRecents: true,
    });
    return {
      status: "pending_verification",
      message: "Opened web checkout fallback. Confirm payment under Orders.",
    };
  } catch (e: any) {
    return {
      status: "unavailable",
      message: e?.message || "PaymentSheet unavailable and no hosted fallback",
    };
  }
}
