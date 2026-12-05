/**
 * App-wide StripeProvider for native PaymentSheet (Wholesale, Restaurant, Beauty, etc.).
 * Publishable key may be empty at boot; payment helpers call initStripe with the
 * server-issued key before presenting PaymentSheet.
 */
import React from "react";
import { StripeProvider } from "@stripe/stripe-react-native";

type Props = { children: React.ReactNode };

export function StripeProviderGate({ children }: Props) {
  const publishableKey =
    process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ||
    process.env.EXPO_PUBLIC_STRIPE_PK ||
    "";

  // StripeProvider children typing oscillates between ReactElement and ReactNode across versions.
  const child = <>{children}</>;

  return (
    <StripeProvider
      publishableKey={publishableKey}
      merchantIdentifier="merchant.com.flexamarket.mobile"
      urlScheme="flexamarket"
    >
      {child}
    </StripeProvider>
  );
}
