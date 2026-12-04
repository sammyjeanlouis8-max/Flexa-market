# Flexa Market — Native vs Web GAP analysis

**Audited:** 2026-12-04  
**Native tree:** `artifacts/mobile/app/**/*.tsx` (see [SCREEN-INVENTORY.md](./SCREEN-INVENTORY.md))  
**Web router:** `artifacts/marketplace/src/App.tsx` (Wouter `Route` declarations)  
**Scope:** Read-only static analysis; app source not modified.

---

## Executive summary

| Area | Finding |
| --- | ---: |
| Native route modules (excl. redirects / layout) | **81** implemented UI |
| In-app WebView routes under `app/` | **0** |
| Hybrid (system browser) routes | **2** (`/stripe-checkout`, `/website`) |
| Placeholder / deferred standalone screens | **1** (`/esim`) |
| `onPress={() => {}}` / `onPress={undefined}` in `artifacts/mobile` | **0** |
| `router.push` / `replace` / static `href:` targets with **no** matching Expo route | **0** (static scan) |
| FlexaBot / push deep-link paths that **differ** from native route naming | **Several** (see Messaging, Support, Wallet modules) |

Vertical labels in the product brief (Restaurant, Beauty/Séduire, Barbershop, etc.) are **not separate native apps** in this monorepo. They map to **category slugs** on `/search` (from API seed data) except **Wholesale**, which is a **bridge product** (wallet transfer recipient source + API), not a browse experience.

---

## 1. Module-by-module GAP matrix

### Market (core marketplace browse & buy)

| | |
| --- | --- |
| **Primary native routes** | `/` (`(tabs)/index`), `/search`, `/listing/[id]`, `/listings/[id]` (alias), `/shop/[id]`, `/offers`, `/(tabs)/cart`, `/checkout`, `/checkout-success`, `/favorites`, `/orders`, `/orders/[id]`, `/track`, `/track/[trackingNumber]` |
| **Web routes** (`artifacts/marketplace`) | `/`, `/search`, `/listings/:id`, `/profile/:id` (seller shop), `/offers`, `/cart`, `/checkout/success`, `/saved`, `/orders`, `/orders/:id`, `/track`, `/track/:trackingNumber` |
| **Missing / weaker native vs web** | Search: web passes `boosted=true` to API; native filters `isBoosted` **client-side only** (`(tabs)/search.tsx`) — Flexa Picks can be incomplete. Web PDP back-navigation stack / scroll restore; native uses standard stack. Web `/listings/:id/video` (VideoPost) — no native equivalent. Guest marketplace country vs signed-in account country messaging on `/settings` hints at web `ShoppingLocationProvider` parity gaps. |
| **High-risk patterns** | `fetchListing` on `/stripe-checkout` and `/boost` uses `user?.country` only, not `MarketplaceContext.country` — **COUNTRY_REQUIRED / wrong market** for cross-country shoppers (see ranked list). Listing flows otherwise pass country with Haiti fallback. |

### Wholesale (Flexa Wholesale bridge — not a browse module)

| | |
| --- | --- |
| **Primary native routes** | `/wallet-transfer` (recipient source `market` \| `wholesale`), `/agents` (wholesale rate chips) |
| **Web routes** | `/wallet/transfer` (same UX), `/wallet/agents`, bridge via API (`artifacts/api-server/src/routes/transfers.ts`, `bridge.ts`) |
| **Missing native** | No native “Wholesale catalog” — by design; wholesale is external app. Agent **dashboard** `/agent` (web `AgentDashboard.tsx`) — native opens `https://flexamarket.com/agents/apply` from wallet instead of `/agents/apply` route. |
| **High-risk** | Wholesale user search failure surfaces `502` copy — handled in UI; depends on bridge uptime. |

### Restaurant

| | |
| --- | --- |
| **Primary native routes** | `/search?category=<slug>` (e.g. `restaurant-equipment` from seed categories) |
| **Web routes** | `/search?category=restaurant-equipment` (same API-driven categories) |
| **Missing native** | No dedicated “Restaurant” hub screen; parity is category strip + search. No restaurant-specific checkout flow beyond standard cart. |
| **High-risk** | None specific; country gate on `fetchListings` applies. |

### Beauty / Séduire

| | |
| --- | --- |
| **Primary native routes** | `/search?category=beauty-health`, `beauty-wellness-services`, `fitness-beauty`, etc. |
| **Web routes** | Same category slugs via `/search` |
| **Missing native** | **“Séduire”** brand string not present in repo — treat as marketing label for beauty vertical only. |
| **High-risk** | None beyond general listing country gate. |

### Barbershop

| | |
| --- | --- |
| **Primary native routes** | No `barbershop` slug in `seedCategories.ts` — nearest: `beauty-wellness-services`, `services` |
| **Web routes** | Same category model |
| **Missing native** | No barbershop-specific UX on either stack in this repo. |
| **High-risk** | N/A |

### Services

| | |
| --- | --- |
| **Primary native routes** | `/search?category=services`, `home-services`, `cleaning-services`, …; service-style listings via `/sell` + `/listing/[id]` |
| **Web routes** | `/search` + `/sell` (video-only / services copy in i18n) |
| **Missing native** | Web seller center accordion / steps (`SellerCenterShell`) — native `ListingEditor` is simpler. |
| **High-risk** | Service listings without photos rely on seller flows in `ListingEditor` + `expo-image-picker`. |

### Digital Services

| | |
| --- | --- |
| **Primary native routes** | `/videos`, `/videos/watch`, `/boost-video`, `/sell` (video-only paths in boost flow) |
| **Web routes** | `/videos`, `/videos/watch`, `/listings/:id/video`, `/booster/*` |
| **Missing native** | `/listings/:id/video` dedicated post page. Booster **create / audiences / help** (`/booster/create`, `/booster/audiences`, `/booster/help`) — native uses `/boost-video` + `/boost` hub. |
| **High-risk** | Paid boost / video boost **blocked on Android** (`boost.tsx`, `subscription.tsx` policy copy). |

### Auto Parts

| | |
| --- | --- |
| **Primary native routes** | `/search?category=auto-parts` |
| **Web routes** | `/search?category=auto-parts` |
| **Missing native** | None beyond general marketplace gaps. |
| **High-risk** | None specific. |

### Videos (promo / discover)

| | |
| --- | --- |
| **Primary native routes** | `/videos`, `/videos/watch`, `/my-videos`, `/boost-video`, `/my-drafts`; overlay `BoostAdOverlay` → `/videos/watch` |
| **Web routes** | `/videos`, `/videos/watch`, `/videos/favorites`, `/settings/videos` → redirects to discover / my videos |
| **Missing native** | `/videos/favorites` (web `VideoFavorites.tsx`). Web `/booster` hub vs native `/my-boosts` (drawer still labels “boosts”; `/booster` redirect → `/boost-video`). |
| **High-risk** | None critical; navigation naming differs (`/messages` vs `/inbox` for seller contact from watch screen uses inbox). |

### Seller Center

| | |
| --- | --- |
| **Primary native routes** | `/sell`, `/sell-edit/[id]`, `/my-listings`, `/my-drafts`, `/sales`, `/analytics`, `/manager`, `/boost`, `/boost-analytics`, `/my-boosts`, `/commission-promo`, `/offers` |
| **Web routes** | `/sell`, `/my-drafts`, `/sales`, `/settings/analytics`, `/manager`, `/boost/:listingId`, `/boost-analytics`, `/booster`, `/offers`, `/settings/payments`, Stripe `/settings/stripe-return` |
| **Missing native** | Stripe Connect onboard **return/refresh** (`/settings/stripe-return`) — sellers may need website to finish Connect. Web “My Shop” `/profile/:id` — native uses `/my-listings` / `/shop/[id]` (functional gap: drawer omits **Reviews & ratings** row present on web menu). Order **label** `/orders/:id/label`, **delivered** `/orders/:id/delivered` — native order detail has ship/confirm but not dedicated label/delivered routes. Inventory **restock** API noted in migration inventory — confirm UI on `/my-listings`. |
| **High-risk** | Boost wallet/card checkout blocked Android (`boost.tsx` alert). |

### Messaging

| | |
| --- | --- |
| **Primary native routes** | `/(tabs)/inbox`, `/chat/[id]` |
| **Web routes** | `/messages`, `/messages/:id` |
| **Missing native** | Voice notes UI, video attachments UI (called out in `native-84-page-map.md`). Push / URL mapping: `notificationDeepLink.ts` maps `messages` regex to `/chat/:id` but **not** bare `/messages` → `/inbox`. `chatbot.tsx` passes web paths through `router.push` unchanged. |
| **High-risk** | Chatbot deep links like `/wallet/transfer`, `/faq` → **+not-found** on native (see Support). |

### Support

| | |
| --- | --- |
| **Primary native routes** | `/support`, `/support/[id]`, `/chatbot`, `/help-center`, `/legal/[slug]` |
| **Web routes** | `/support`, `/support/:id`, `/chatbot`, `/help-center`, `/faq`, `/contact`, `/about`, plus policy paths (`/privacy-policy`, `/refund-policy`, …) |
| **Missing native** | Standalone `/faq`, `/contact`, `/about` — content largely folded into `/help-center` + `/legal/*`. FlexaBot corpus links (`FLEXA_DEEP_LINKS` in API) use **web paths** (`/faq`, `/refund-policy`, `/wallet/transfer`, `/prohibited-items`, `/flex-card`) without native aliases. |
| **High-risk** | `chatbot.tsx` `openLink()` uses `router.push(path)` for non-HTTP paths — **broken navigation** for several bot suggestions. |

### Notifications

| | |
| --- | --- |
| **Primary native routes** | `/notifications`, `/settings/notifications`, `PushBootstrap` (headless) |
| **Web routes** | In-layout bell + APIs; `/settings/notifications` |
| **Missing native** | FCM delivery proof on physical device (QA BLOCKED). Foreground notification parity with web sound worker. Identity verified notification maps to `/kyc` in `notificationsApi.ts` — no settings/identity row. |
| **High-risk** | Incomplete deep-link coverage for web URLs in push payload (only subset in `notificationDeepLink.ts`). |

### Subscriptions

| | |
| --- | --- |
| **Primary native routes** | `/subscription` |
| **Web routes** | `/subscription`, `/admin/vip-subscriptions` |
| **Missing native** | In-app purchase / wallet-pay on Android **explicitly blocked** (`subscription.tsx`). Play Billing integration still open (`native-84-page-map.md` BLOCKED). |
| **High-risk** | Users can view plans but cannot complete purchase in app — must use website (policy). |

### Settings

| | |
| --- | --- |
| **Primary native routes** | `/settings`, `/settings/security`, `/settings/notifications`, `/settings/privacy`, `/settings/payments`, `/settings/help`, `/addresses`, `/edit-profile`, `/language-picker`, `/delete-account` |
| **Web routes** | `/settings`, `/settings/*`, `/settings/identity`, `/settings/preferences`, `/settings/addresses`, `/profile/edit` |
| **Missing native** | `/settings/identity` → native `/kyc` exists but **not linked** from settings hub. `/settings/preferences` (web theme/locale hub) — native only language via `/language-picker` + drawer toggle. `/profile/edit` path alias (native `/edit-profile`). |
| **High-risk** | None critical. |

### Identity (auth + verification)

| | |
| --- | --- |
| **Primary native routes** | `/auth/login`, `/auth/register`, `/auth/login-phone`, `/auth/forgot-password`, `/kyc`, `AuthGlobe` in auth shell |
| **Web routes** | Same auth paths + `/auth/suspended`, `/auth/set-new-password`, `/settings/identity`, `/kyc` |
| **Missing native** | `/auth/suspended`, `/auth/set-new-password`. Email change deferred to website (`native-84-page-map.md`). Driver **selfie** capture: web `/driver-selfie` (`DriverSelfieMobile.tsx`) — **no native route**; driver apply has no `ImagePicker`/camera usage. |
| **High-risk** | KYC uses `expo-image-picker` only (gallery), not camera — may block live selfie anti-fraud parity. |

### Driver

| | |
| --- | --- |
| **Primary native routes** | `/driver-apply`, `/driver-dashboard`, `/delivery/job/[id]`; redirects `/delivery/apply`, `/driver/dashboard` |
| **Web routes** | `/delivery/apply`, `/driver/dashboard`, `/driver/status`, `/delivery/job/:id`, `/driver-selfie` |
| **Missing native** | `/driver/status` (`DriverApplicationStatus.tsx`). Selfie verification step. `/delivery/suspended` (`DriverSuspensionPage`). |
| **High-risk** | Application without selfie may fail admin approval workflow vs web. |

### Delivery

| | |
| --- | --- |
| **Primary native routes** | `/delivery-tracking` (query `id`), `/track`, `/track/[trackingNumber]`, buyer order tracking from `/orders/[id]` |
| **Web routes** | `/delivery/tracking/:id`, `/track`, `/track/:trackingNumber` |
| **Missing native** | Path shape differs (`/delivery-tracking?id=` vs `/delivery/tracking/:id`) — deep links from web URLs need normalization in push/chatbot. |
| **High-risk** | None if params passed correctly from order detail (`pathname: "/delivery-tracking"`). |

### Wallet / Flexa Card

| | |
| --- | --- |
| **Primary native routes** | `/wallet`, `/wallet-transfer`, `/wallet-history`, `/wallet-card`, `/wallet-cashout`, `/flex-card-repay`, `/agents`, `/bnpl`, `/loans`, `/credit-score`, `/commission-promo`, `/stripe-checkout` |
| **Web routes** | `/wallet`, `/wallet/transfer`, `/wallet/history`, `/flex-card/repay`, `/wallet/agents`, `/agent`, `/agents/apply`, `/bnpl`, `/loans`, `/credit-score` |
| **Missing native** | `/agent` dashboard. `/agents/apply` native route (uses external browser). Wallet **top-up / card recharge** blocked Android + server guard (`wallet.tsx`). Virtual card **debt** admin on web `/admin/flex-card` — native admin module exists. |
| **High-risk** | **Hybrid checkout:** `stripe-checkout` + `website` use `expo-web-browser` (acceptable). Legacy `SafeWebView.tsx` still encodes WebView → `/stripe-checkout?url=` — not used by Expo routes but risky if legacy entry enabled. Wallet transfer web path `/wallet/transfer` not aliased for chatbot. |

### Admin / Flexa Control

| | |
| --- | --- |
| **Primary native routes** | `/admin`, `/admin/orders`, `/admin/payments`, `/admin/analytics`, `/admin/more`, `/admin/[module]` + `AdminActionList` kinds |
| **Web routes** | `/admin`, `/admin/operations`, `/admin/users`, … `/admin/fraud`, `/admin/vehicles`, `/admin/drivers/live`, broadcast pages, etc. (`App.tsx` lines 285–394) |
| **Missing native** | Web-only admin panels without first-class native screens: **`/admin/fraud`**, **`/admin/vehicles`**, **`/admin/drivers/live`** — reachable as `/admin/[module]` with `kind: generic` (reduced UI). `/admin?tab=moderation` web drawer link vs native `/admin/moderation`. |
| **High-risk** | Staff navigation relies on `adminModules.ts` hrefs — all resolve to `/admin/[module]` (OK). Command center push CTA → `/admin/push-notifications` (OK). |

---

## 2. Static scans (`artifacts/mobile`)

### 2.1 Empty / TODO handlers

| Pattern | Result |
| --- | --- |
| `onPress={() => {}}` | **0** matches |
| `onPress={undefined}` | **0** matches |
| `TODO` / `FIXME` in `*.tsx` / `*.ts` app code | **0** functional TODO handlers; documentation references only |
| `coming soon` / `placeholder` / `not implemented` | **`/esim`** (`EsimDeferredScreen`) — explicit DEFERRED badge; `NativePlaceholder.tsx` exists but **not wired** to any route; subscription/boost/wallet copy references Android policy blocks |

### 2.2 `router.push` / `replace` vs route files

Automated scan of `router.push` / `replace` and static `href: "/…"` in `artifacts/mobile/**/*.tsx` against Expo file routes:

- **Unmatched targets:** **none**
- **Note:** Targets like `/admin/stripe-transactions` match `/admin/[module]` dynamic route.

### 2.3 ImagePicker / DocumentPicker / Camera

| File | Usage |
| --- | --- |
| `artifacts/mobile/components/seller/ListingEditor.tsx` | `expo-image-picker` — `launchImageLibraryAsync` |
| `artifacts/mobile/app/chat/[id].tsx` | `expo-image-picker` — chat image upload |
| `artifacts/mobile/app/kyc.tsx` | `expo-image-picker` — document + selfie |
| `artifacts/mobile/app/boost-video.tsx` | `expo-image-picker` — campaign media |
| `artifacts/mobile/app/edit-profile.tsx` | `expo-image-picker` — avatar |
| `artifacts/mobile/app.json` | `NSCameraUsageDescription` declared — **no `launchCameraAsync` usage found** |
| DocumentPicker | **not used** in native tree |

### 2.4 `fetchListing` / `/listings/` without country

| Location | Country passed? |
| --- | --- |
| `lib/api.ts` `fetchListing` | Appends `?country=` only when `opts.country` non-empty; comment documents **400 COUNTRY_REQUIRED** |
| `app/listing/[id].tsx` | Yes — `country \|\| user?.country \|\| "Haiti"` |
| `app/sell-edit/[id].tsx` | Yes — `country \|\| "Haiti"` |
| `app/stripe-checkout.tsx` | **Partial** — `user?.country \|\| "Haiti"` only (ignores marketplace picker) |
| `app/boost.tsx` | **Partial** — same as stripe-checkout |
| Direct `apiFetch(\`/listings/${id}`)` | Only via `fetchListing` helper |

All `fetchListings` call sites located pass `country` from `MarketplaceContext`.

### 2.5 WebView shortcuts

| Item | Status |
| --- | --- |
| `app/**/*.tsx` | **No** `react-native-webview` in router screens (per inventory) |
| `components/SafeWebView.tsx` | Legacy; intercepts Stripe URLs → `router.push('/stripe-checkout?url=…')` — **current** `stripe-checkout.tsx` expects `listingId`, not `url` |
| `app/website.tsx` | Hybrid — `WebBrowser.openBrowserAsync("https://flexamarket.com")` |
| `app/stripe-checkout.tsx` | Hybrid — hosted Stripe session URL |

---

## 3. Top 25 ranked fix candidates (P0 / P1)

| Rank | Sev | Issue | Primary file(s) |
| ---: | --- | --- | --- |
| 1 | **P0** | `fetchListing` omits `MarketplaceContext.country` on Stripe checkout — DR/export shoppers can hit **COUNTRY_REQUIRED** or wrong listing market | `artifacts/mobile/app/stripe-checkout.tsx` |
| 2 | **P0** | Same country gap on paid **boost** listing preview | `artifacts/mobile/app/boost.tsx` |
| 3 | **P0** | FlexaBot `openLink` pushes **web-only paths** (`/faq`, `/wallet/transfer`, `/refund-policy`, `/prohibited-items`, `/flex-card`) → native 404 | `artifacts/mobile/app/chatbot.tsx`, `artifacts/api-server/src/lib/chatbotKnowledge.ts` |
| 4 | **P0** | Push deep-link mapper ignores `/messages` and many web URL paths (only partial regex) | `artifacts/mobile/lib/notificationDeepLink.ts` |
| 5 | **P0** | Driver apply **no selfie** / no `/driver-selfie` route vs web anti-fraud flow | `artifacts/mobile/app/driver-apply.tsx`, web `DriverSelfieMobile.tsx` |
| 6 | **P0** | Android **wallet top-up** / card recharge blocked — ensure all entry points fail loudly (regression risk) | `artifacts/mobile/app/wallet.tsx`, `artifacts/mobile/lib/walletApi.ts` |
| 7 | **P0** | Android **subscription** purchase blocked — revenue / parity | `artifacts/mobile/app/subscription.tsx` |
| 8 | **P0** | Android **paid boost** checkout blocked | `artifacts/mobile/app/boost.tsx` |
| 9 | **P1** | `/settings/identity` not linked; KYC only via notification hook | `artifacts/mobile/app/settings.tsx` |
| 10 | **P1** | Cash **agent dashboard** `/agent` missing (directory only) | Web `AgentDashboard.tsx`, native `agents.tsx` |
| 11 | **P1** | Agent apply uses **external browser** not native route `/agents/apply` | `artifacts/mobile/app/wallet.tsx` |
| 12 | **P1** | **Flexa Picks** (`boosted=true`) client filter only; web uses API `boosted` param | `artifacts/mobile/app/(tabs)/search.tsx` |
| 13 | **P1** | Stripe Connect **onboard return** paths missing | Web `/settings/stripe-return`, native sell flow |
| 14 | **P1** | **Music** upload / earnings / public player routes missing | Web `/music/upload`, `/music/earnings`, `/music/play/:id` vs `music.tsx` |
| 15 | **P1** | **Video favorites** screen missing | Web `/videos/favorites` |
| 16 | **P1** | **Booster** hub (`/booster/create`, audiences, help) vs native `/boost-video` only | Web `App.tsx` booster routes |
| 17 | **P1** | Order **label** + **delivered** celebration routes | Web `/orders/:id/label`, `/orders/:id/delivered` |
| 18 | **P1** | Auth **suspended** + **set-new-password** screens missing | Web `/auth/suspended`, `/auth/set-new-password` |
| 19 | **P1** | Driver **application status** + **suspension** pages | Web `/driver/status`, `/delivery/suspended` |
| 20 | **P1** | Admin **fraud / vehicles / live drivers map** — generic module shell only | Web `AdminFraudPanel`, `AdminVehiclePanel`, `AdminDriversLiveMap` |
| 21 | **P1** | Drawer omits **Reviews & ratings** (web links to `/profile/:id`) | `artifacts/mobile/components/shell/AppDrawer.tsx` |
| 22 | **P1** | Chat: **voice notes** + **video attachments** UI | `artifacts/mobile/app/chat/[id].tsx` |
| 23 | **P1** | Legacy **SafeWebView** stripe URL handoff incompatible with current checkout params | `artifacts/mobile/components/SafeWebView.tsx` |
| 24 | **P1** | **eSIM** route is explicit DEFERRED — product expectation gap | `artifacts/mobile/app/esim.tsx` |
| 25 | **P1** | **FCM** end-to-end proof still blocked in QA environments | `artifacts/mobile/components/PushBootstrap.tsx`, QA reports |

---

## 4. Web route index (reference)

All primary web paths are declared in `artifacts/marketplace/src/App.tsx` (`LayoutRoutes` + root `Router`). Native parity mapping defaults:

| Web path | Native path |
| --- | --- |
| `/checkout/success` | `/checkout-success` |
| `/wallet/transfer` | `/wallet-transfer` |
| `/wallet/history` | `/wallet-history` |
| `/flex-card/repay` | `/flex-card-repay` |
| `/profile/edit` | `/edit-profile` |
| `/messages` | `/(tabs)/inbox` |
| `/messages/:id` | `/chat/:id` |
| `/saved` | `/favorites` |
| `/listings/:id` | `/listing/[id]` or `/listings/[id]` |
| `/delivery/tracking/:id` | `/delivery-tracking` (+ `id` param) |
| `/delivery/apply` | `/driver-apply` (redirect) |
| `/driver/dashboard` | `/driver-dashboard` (redirect) |
| `/wallet/agents` | `/agents` |
| `/settings/addresses` | `/addresses` |
| `/settings/analytics` | `/analytics` |
| Policy URLs (`/privacy-policy`, …) | `/legal/[slug]` where slug mapped in `legalContent.ts` |

Paths with **no native route file** (website or browser only): `/faq`, `/contact`, `/about`, `/driver-selfie`, `/agent`, `/agents/apply`, `/auth/suspended`, `/auth/set-new-password`, `/driver/status`, `/delivery/suspended`, `/music/upload`, `/music/earnings`, `/music/play/:id`, `/videos/favorites`, `/orders/:id/label`, `/orders/:id/delivered`, `/settings/stripe-return`, `/settings/identity` (use `/kyc`), `/settings/preferences`, `/booster/create`, `/admin/fraud`, `/admin/vehicles`, `/admin/drivers/live`, and other web-only admin pages — unless opened via `/website` or system browser.

---

## 5. Method

1. Loaded [SCREEN-INVENTORY.md](./SCREEN-INVENTORY.md) route table (94 files, 82 distinct paths).
2. Parsed web routes from `artifacts/marketplace/src/App.tsx`.
3. Ran ripgrep scans for handlers, TODOs, pickers, `fetchListing`, WebBrowser/WebView.
4. Ran Node script to compare static `router.push` / `href` targets to Expo file routes (dynamic `[module]` counted).
5. Cross-checked `artifacts/mobile/docs/native-84-page-map.md` and `artifacts/api-server/src/lib/chatbotKnowledge.ts` for known partial features.

---

_Generated for QA full-audit track; no application source changes._