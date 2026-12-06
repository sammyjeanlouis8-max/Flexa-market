/**
 * App-wide Stripe gate.
 *
 * Current TestFlight / Play binaries do not link @stripe/stripe-react-native.
 * This OTA overlay must not hard-import that package (bundle + runtime crash).
 * After the next native binary ships Stripe, restore the real StripeProvider.
 */
import React from "react";

type Props = { children: React.ReactNode };

export function StripeProviderGate({ children }: Props) {
  return <>{children}</>;
}
