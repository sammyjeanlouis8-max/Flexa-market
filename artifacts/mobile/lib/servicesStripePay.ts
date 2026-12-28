/**
 * Flexa Services online payment presenter (Beauty PaymentSheet pattern).
 */
import * as WebBrowser from "expo-web-browser";
import { getApiBase } from "./api";

export type ServicesPaymentPresentResult =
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
}): Promise<ServicesPaymentPresentResult | null> {
  try {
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
      merchantDisplayName: input.merchantDisplayName || "Flexa Services",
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

export async function presentServicesPayment(input: {
  clientSecret: string;
  bookingId: number;
  token: string;
  country?: string | null;
  merchantDisplayName?: string;
}): Promise<ServicesPaymentPresentResult> {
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

  const base = (process.env.EXPO_PUBLIC_WEB_ORIGIN || "https://flexamarket.com").replace(/\/$/, "");
  const url = `${base}/services/booking/${input.bookingId}?pay=1`;
  try {
    const result = await WebBrowser.openBrowserAsync(url, {
      enableDefaultShareMenuItem: false,
      showInRecents: true,
    });
    if (result.type === "cancel" || result.type === "dismiss") {
      return {
        status: "pending_verification",
        message: "Browser closed before confirmation. Refresh booking status.",
      };
    }
    return {
      status: "pending_verification",
      message: "Browser closed. Verify booking payment status on the server.",
    };
  } catch (e: any) {
    return { status: "failed", message: e?.message || "Could not open payment page" };
  }
}
