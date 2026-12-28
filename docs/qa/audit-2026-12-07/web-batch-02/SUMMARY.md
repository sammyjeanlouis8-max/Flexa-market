# WEB INTERACTIVE batch 02 — https://flexamarket.com (2026-12-07)
Playwright + Chrome headless 1440x900, country Haiti, superadmin login via UI. Emails/tokens redacted. No listing published, no Stripe, no bans, no deploy.

| # | Flow | Verdict | Evidence |
|---|---|---|---|
| 1 | Login via UI | PASS | screens/01a, 01b |
| 2 | Home → category link → search "brosse" → PDP /listings/145 | PASS | 02a, 02b, 02c |
| 3 | /sell fill title, category (Appliances/Air Conditioners), price 9.99; STOPPED before Publish (no listing created, nothing to delete) | PASS | 03a–03e |
| 4 | Settings + preferences visible | PASS | 04a, 04b |
| 5 | /admin sidebar raw i18n keys | **FAIL** – still raw: admin.tabAppeals, adminNav.homeBanners, adminNav.restaurants, adminNav.services, adminNav.wholesale, adminNav.aiControl | 05a–05c |
| 6 | Admin media reviews | PARTIAL – no admin web route; GET /api/admin/media-reviews → 200 with queue; /booster/media page loads | 06a |
| 7a/b/c | Cart / Orders (2 orders) / Messages + thread | PASS (7c has 2× 504 on /api/messages/:id/translate) | 07a–07d |
| 8 | Wholesale (click Suppliers → /wholesale/map) + Restaurant (click Popular Dishes → /restaurant/discover?sort=popular) | PASS | 08a–08d |

## Defects
1. Admin sidebar shows raw i18n keys (6, listed above) — still present.
2. Many "MISSING TRANSLATION" console errors in prod (home.hero*, home.homepagePromotions, search.discoverIn, listing.*, sell.*, adminControl.*, wholesale.*); see WEB_BATCH_02.json.
3. 504 on /api/messages/663/translate and /665/translate when opening messages.
4. No admin web UI for media-review queue (API only).
5. Minor: /sell preview shows a placeholder car image for an Appliances listing; /restaurant/discover?sort=popular shows generic "Near You (0)" empty state with no "popular dishes" heading (Haiti).
