# Secrets & Stripe inventory (names only)

**Generated:** 2026-12-07 (America/New_York)  
**Policy:** Never use live payment credentials for test charges. Never paste secret values into chat.

## Exact credentials required to unblock multi-role + payments

Add these as **Cloud Agent / Cursor secrets** (names only below). Each role needs a real production (or staging twin) account with that role’s permissions already granted in the DB.

| Secret name | Required permission / role | Unblocks |
|-------------|---------------------------|----------|
| `FLEXA_TEST_SUPERADMIN_EMAIL` + `_PASSWORD` | `isSuperAdmin` | Admin matrix (present) |
| `FLEXA_TEST_ADMIN_EMAIL` + `_PASSWORD` | `isAdmin` (non-super) | Admin RBAC vs superadmin |
| `FLEXA_TEST_BUYER_EMAIL` + `_PASSWORD` | buyer / default user | Checkout, messaging, orders |
| `FLEXA_TEST_SELLER_EMAIL` + `_PASSWORD` | seller / listing owner | Publish, edit, payouts view |
| `FLEXA_TEST_DRIVER_EMAIL` + `_PASSWORD` | Livrezon driver | Delivery accept/rate flows |
| `FLEXA_TEST_PROVIDER_EMAIL` + `_PASSWORD` | Services provider | Services jobs |
| `FLEXA_TEST_RESTAURANT_EMAIL` + `_PASSWORD` | Restaurant owner | Restaurant ops |
| `FLEXA_TEST_MODERATOR_EMAIL` + `_PASSWORD` | moderator role | Moderation queue |
| `FLEXA_TEST_SUPPORT_EMAIL` + `_PASSWORD` | support agent | Support tickets |
| `DO_API_TOKEN` | DigitalOcean API write/read | Deploy logs / App Platform diagnose |
| `STRIPE_TEST_PUBLISHABLE_KEY` (`pk_test_…`) | Stripe **test** mode | PaymentSheet / checkout QA |
| `STRIPE_TEST_SECRET_KEY` (`sk_test_…`) | Stripe **test** mode server | PaymentIntent / refund / webhook QA |
| Optional: staging `FLEXA_WEB_ORIGIN` | Non-prod host | Isolate test charges from live |

## Cloud Agent env (this VM)

| Name | Present | Purpose |
|------|:-------:|---------|
| `FLEXA_TEST_SUPERADMIN_EMAIL` | yes | Live API/web audit login |
| `FLEXA_TEST_SUPERADMIN_PASSWORD` | yes | Live API/web audit login |
| All other `FLEXA_TEST_*` roles | **no** | Multi-role matrix **BLOCKED** |
| `DO_API_TOKEN` | **no** | Deploy/log diagnostics limited |
| Stripe test keys | **no** | Payment workflows **BLOCKED** |

## Production Stripe (read-only probe)

- `GET /api/stripe/config` → publishable key prefix **`pk_live_`**
- Live charges on production are **forbidden** for this audit
- Required: bind Stripe **test** keys to a **staging** App Platform service (or feature-flagged test mode) — do **not** replace production live keys

## Injection checklist for Sammy
1. Create/confirm one account per role above with correct flags/roles in Neon
2. Store email/password pairs in Cursor Cloud Agent secrets (never in git)
3. Provision Stripe test mode keys on a staging environment; point QA PaymentSheet at `pk_test_`
4. Optionally add `DO_API_TOKEN` for deploy log access
