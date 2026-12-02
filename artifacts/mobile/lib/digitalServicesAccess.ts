/**
 * Digital Services checkout gate.
 * Keep in sync with api-server + marketplace `DIGITAL_SERVICES_CHECKOUT_ENABLED`.
 *
 * false → catalog/browse OK; checkout / payment UI must refuse (Phase 10 compliance).
 * Do not invent Stripe-enabled native IAP for digital goods while this is false.
 */
export const DIGITAL_SERVICES_CHECKOUT_ENABLED = false;

export const DIGITAL_SERVICES_PUBLIC_LAUNCH = true;

export function isDigitalServicesCheckoutEnabled(): boolean {
  return DIGITAL_SERVICES_CHECKOUT_ENABLED;
}
