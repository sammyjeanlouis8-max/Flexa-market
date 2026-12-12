/**
 * Web stub for @stripe/stripe-react-native — native PaymentSheet is unavailable
 * on Expo web; StripeProviderGate soft-gates when StripeProvider is null.
 */
module.exports = {
  StripeProvider: undefined,
  initStripe: async () => undefined,
  useStripe: () => ({}),
  usePaymentSheet: () => ({
    initPaymentSheet: async () => ({ error: { message: "Stripe native unavailable on web" } }),
    presentPaymentSheet: async () => ({ error: { message: "Stripe native unavailable on web" } }),
  }),
  CardField: () => null,
  PaymentSheet: undefined,
};
