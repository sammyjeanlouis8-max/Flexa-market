/**
 * Séduire Beauty online payment presenter.
 * Prefers native Stripe PaymentSheet when @stripe/stripe-react-native is linked
 * (EAS production / dev client). Falls back to opening the hosted beauty booking
 * confirmation page so Payment Element can complete the same PaymentIntent.
 */
import * as WebBrowser from "expo-web-browser";
import { getApiBase } from "./api";

export type BeautyPaymentPresentResult =
  | { status: "completed" }
  | { status: "canceled" }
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
}): Promise<BeautyPaymentPresentResult | null> {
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
      merchantDisplayName: input.merchantDisplayName || "Séduire Beauty",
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

export async function presentBeautyPayment(input: {
  clientSecret: string;
  appointmentId: number;
  token: string;
  country?: string | null;
  merchantDisplayName?: string;
}): Promise<BeautyPaymentPresentResult> {
  if (!input.clientSecret) {
    return { status: "unavailable", message: "PaymentIntent client secret missing" };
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

  // Hosted fallback: same PaymentIntent reconciled by Stripe webhooks.
  const base = (process.env.EXPO_PUBLIC_WEB_ORIGIN || "https://flexamarket.com").replace(/\/$/, "");
  const url = `${base}/beauty/booking/${input.appointmentId}?pay=1`;
  try {
    const result = await WebBrowser.openBrowserAsync(url, {
      enableDefaultShareMenuItem: false,
      showInRecents: true,
    });
    if (result.type === "cancel" || result.type === "dismiss") {
      return { status: "canceled" };
    }
    // User may have completed payment in browser; caller should refresh appointment status.
    return { status: "completed" };
  } catch (e: any) {
    return {
      status: "failed",
      message: e?.message || "Could not open payment page",
    };
  }
}
