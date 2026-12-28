import { Platform } from "react-native";
import { getApiBase } from "@/lib/api";
import { withNativeStoreHeaders } from "@/lib/nativeStoreUa";

export type DigitalDevisStatus = {
  status: string;
  amountCents: number;
  amountPaidCents: number;
  currency: string;
  paymentIntentStatus: string | null;
  paymentPendingConfirmation?: boolean;
};
export type DigitalDevisCheckout = {
  amountCents: number;
  currency: string;
  clientSecret: string;
  publishableKey: string;
  paymentIntentId: string;
};

async function request<T>(id: number, token: string, suffix: "status" | "checkout", body?: object, signal?: AbortSignal): Promise<T> {
  if (!Number.isSafeInteger(id) || id <= 0 || !token) throw new Error("Devis introuvable. Connectez-vous.");
  const res = await fetch(`${getApiBase()}/chat/payment-requests/${id}/${suffix}`, {
    method: body ? "POST" : "GET",
    headers: withNativeStoreHeaders({ Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" }),
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || "Impossible de charger le devis.");
  return data as T;
}

export function fetchDigitalDevisStatus(id: number, token: string, signal?: AbortSignal) {
  return request<DigitalDevisStatus>(id, token, "status", undefined, signal);
}

export function startDigitalDevisCheckout(id: number, token: string, mode: "full" | "partial", amountCents?: number) {
  return request<DigitalDevisCheckout>(id, token, "checkout", { method: "stripe", mode, amountCents });
}

/** Native only. No Safari/Chrome fallback and no token in external URLs. */
export async function presentDigitalDevisPayment(checkout: DigitalDevisCheckout): Promise<"completed" | "canceled"> {
  if (!checkout.clientSecret || !checkout.publishableKey) throw new Error("Paiement Stripe indisponible.");
  // Old builds without the Stripe module fail safely instead of opening the browser.
  const Stripe = require("@stripe/stripe-react-native") as typeof import("@stripe/stripe-react-native");
  await Stripe.initStripe({
    publishableKey: checkout.publishableKey,
    merchantIdentifier: "merchant.com.flexamarket.mobile",
    urlScheme: "flexamarket",
  });
  const init = await Stripe.initPaymentSheet({
    paymentIntentClientSecret: checkout.clientSecret,
    merchantDisplayName: "Flexa Market",
    allowsDelayedPaymentMethods: false,
    returnURL: "flexamarket://stripe-redirect",
    // Merchant country is the US Stripe platform, not the buyer's country.
    ...(Platform.OS === "ios" ? { applePay: { merchantCountryCode: "US" } } : {}),
    ...(Platform.OS === "android" ? {
      googlePay: { merchantCountryCode: "US", testEnv: checkout.publishableKey.startsWith("pk_test_") },
    } : {}),
  });
  if (init.error) throw new Error(init.error.message || "Impossible d’ouvrir le paiement.");
  const presented = await Stripe.presentPaymentSheet();
  if (presented.error) {
    if (presented.error.code === "Canceled") return "canceled";
    throw new Error(presented.error.message || "Le paiement a échoué.");
  }
  return "completed";
}
