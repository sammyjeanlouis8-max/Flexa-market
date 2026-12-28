/**
 * App-wide StripeProvider for native PaymentSheet (Wholesale, Restaurant, Beauty, etc.).
 * Soft-gates when @stripe/stripe-react-native is not linked in the installed binary
 * (fingerprint OTAs must not crash TestFlight / Play builds that predate Stripe RN).
 * Publishable key may be empty at boot; payment helpers call initStripe with the
 * server-issued key before presenting PaymentSheet.
 */
import React from "react";

type Props = { children: React.ReactNode };

type StripeProviderComponent = React.ComponentType<{
  publishableKey: string;
  merchantIdentifier?: string;
  urlScheme?: string;
  children?: React.ReactNode;
}>;

function loadStripeProvider(): StripeProviderComponent | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@stripe/stripe-react-native") as {
      StripeProvider?: StripeProviderComponent;
    };
    return mod.StripeProvider ?? null;
  } catch {
    return null;
  }
}

const StripeProvider = loadStripeProvider();

export function StripeProviderGate({ children }: Props) {
  const publishableKey =
    process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY ||
    process.env.EXPO_PUBLIC_STRIPE_PK ||
    "";

  const child = <>{children}</>;

  if (!StripeProvider) {
    return child;
  }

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
