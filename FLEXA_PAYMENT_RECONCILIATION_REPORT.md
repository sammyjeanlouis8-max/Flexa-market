# Flexa Market — Payment Reconciliation Report

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf` · **Date:** 2026-12-01 (America/New_York)

## Authorized model

- Physical goods: Stripe Checkout/PaymentIntent with webhook confirmation
- Native apps: Stripe-only; wallet cart checkout rejected for store UAs
- Beauty: Stripe helpers; pay-at-location allowed
- Digital services checkout: disabled (checkoutEnabled false)

## Validation

| Check | Result |
|-------|--------|
| Webhook signature | constructEvent required |
| Duplicate events | conflict ignore + lease retry |
| Admin mark paid | evidence required |
| Native wallet | blocked on main |
| PaymentSheet | not implemented |
| Stripe live E2E in this VM | not executed |

## Remaining

Multi-item native cart still sequential single-item Stripe sessions.
