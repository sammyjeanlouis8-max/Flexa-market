# Secrets & Stripe inventory (names only)

**Generated:** 2026-12-07 (America/New_York)  
**Policy:** Never use live payment credentials for test charges.

## Cloud Agent env (this VM)

| Name | Present | Purpose |
|------|:-------:|---------|
| `FLEXA_TEST_SUPERADMIN_EMAIL` | yes | Live API/web audit login |
| `FLEXA_TEST_SUPERADMIN_PASSWORD` | yes | Live API/web audit login |
| `FLEXA_TEST_ADMIN_*` | **no** | Admin (non-super) matrix |
| `FLEXA_TEST_BUYER_*` | **no** | Buyer checkout / messaging |
| `FLEXA_TEST_SELLER_*` | **no** | Seller listing / payouts |
| `FLEXA_TEST_DRIVER_*` | **no** | Livrezon driver flows |
| `FLEXA_TEST_PROVIDER_*` | **no** | Services provider |
| `FLEXA_TEST_RESTAURANT_*` | **no** | Restaurant owner |
| `FLEXA_TEST_MODERATOR_*` | **no** | Moderation RBAC |
| `FLEXA_TEST_SUPPORT_*` | **no** | Support RBAC |
| `DO_API_TOKEN` | **no** | Actions deploy + App Platform logs |
| `STRIPE_TEST_*` / `STRIPE_SECRET_KEY` (test) | **no** | Test-mode PaymentSheet |

## Production Stripe (read-only probe)

- `GET /api/stripe/config` → `publishableKey` prefix **`pk_live_`**
- Test charges on production **BLOCKED** by policy and by live publishable key
- Required for verified payment readiness: Stripe **test** publishable + secret on a staging app, or a dedicated test mode flag that never touches live balances

## Injection checklist for Sammy
1. Add multi-role `FLEXA_TEST_*` pairs to Cloud Agent / Cursor secrets (not chat paste)
2. Add `DO_API_TOKEN` so Actions Deploy and log pulls can be diagnosed without UI-only access
3. Provide Stripe **test** keys for a non-prod target — do not rotate prod live keys for QA
