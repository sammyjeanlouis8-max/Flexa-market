/**
 * Wholesale B2B Stripe presenter — PaymentSheet when native module linked,
 * otherwise hosted web checkout for the same PaymentIntent.
 * Browser dismiss is NEVER treated as paid.
 */
import * as WebBrowser from "expo-web-browser";
import { getApiBase } from "./api";

export type WholesalePaymentPresentResult =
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
}): Promise<WholesalePaymentPresentResult | null> {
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
      merchantDisplayName: "Flexa Wholesale",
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

export async function presentWholesalePayment(input: {
  clientSecret: string;
  paymentRequestId: number;
  token: string;
  country?: string | null;
}): Promise<WholesalePaymentPresentResult> {
  if (!input.clientSecret) {
    return { status: "unavailable", message: "PaymentIntent client secret missing" };
  }

  const publishableKey = await fetchPublishableKey(input.token, input.country);
  if (publishableKey) {
    const native = await presentNativePaymentSheet({
      clientSecret: input.clientSecret,
      publishableKey,
    });
    if (native) return native;
  }

  const base = (process.env.EXPO_PUBLIC_WEB_ORIGIN || "https://flexamarket.com").replace(/\/$/, "");
  const url = `${base}/wholesale/payments/${input.paymentRequestId}`;
  try {
    const result = await WebBrowser.openBrowserAsync(url, {
      enableDefaultShareMenuItem: false,
      showInRecents: true,
    });
    if (result.type === "cancel" || result.type === "dismiss") {
      return {
        status: "pending_verification",
        message: "Browser closed before confirmation. Refresh payment status from the server.",
      };
    }
    return {
      status: "pending_verification",
      message: "Browser closed. Verify payment status on the server (webhook).",
    };
  } catch (e: any) {
    return { status: "failed", message: e?.message || "Could not open payment page" };
  }
}
