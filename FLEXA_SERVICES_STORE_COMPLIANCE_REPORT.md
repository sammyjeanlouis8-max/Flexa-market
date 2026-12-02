# Flexa Services — App Store / Play Store & Security Compliance Report

**Branch:** `cursor/flexa-services-premium-photo-ui-b4c8`  
**Scope:** Flexa Services module only (web + native clients + API).

## Imagery / licensing
- Category, hero, and domain-cover photos are **AI-generated illustrative assets**, bundled as WebP.
- UI copy discloses that category photographs do **not** depict registered providers.
- No watermarked stock; Unsplash remote defaults removed from Services catalogs.

## Native functionality
- Existing Services navigation (Home, My Bookings, Safety, Services Center, Favorites) preserved.
- Hub CTAs route to discover / categories / book / safety / onboarding.
- Digital vs Local discovery filters added; unfinished beauty leftover discover chips removed on mobile.

## User safety / trust & safety
- Safety Center, PINs, incidents, trusted contacts, support entry points retained.
- Reporting / blocking remain available through existing Services/report & platform block flows.
- Verified badge still reflects real `identityStatus` only.

## Permissions
- Location requested only for local discovery (web geolocation / Expo Location). Manual country selection always available.
- No new unnecessary permission prompts introduced.

## Payments
| Domain | Web Stripe | Native store apps |
|---|---|---|
| Local / physical on-site services | Allowed via existing Services Stripe PaymentIntents where permitted | Allowed (physical service) via existing path |
| Digital / remote freelance | Allowed on web pending country/payment eligibility | **Blocked** until per-transaction-type policy review (`digital_goods_review_required`) |

No IAP circumvention. Digital native checkout intentionally refuses with store-compatible error code.

## Privacy / secrets
- Private residential addresses remain non-public.
- No client exposure of API keys / DB credentials.
- Identity documents & selfies continue to use existing private verification pipelines (not public catalog imagery).

## Residual risks / follow-ups before production approval
1. Run full Expo Android + iOS smoke on device/simulator (not available in this agent VM).
2. Apply `services_businesses.service_domain.v1` migration on DigitalOcean Postgres and confirm category seed upsert for digital slugs.
3. Legal/product review of each digital transaction type vs Apple 3.1.x / Google Play Payments before enabling native digital checkout.
4. Capture production screenshots after DO deploy with real (non-fabricated) provider inventory.
