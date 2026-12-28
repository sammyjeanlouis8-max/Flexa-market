# Module Map

> Generated: 2026-12-07 | Git ref: `main` @ `05dd79525787386d3b58ce05d0bc0d6a03f636ae`

Maps product modules to primary marketplace web paths, mobile file routes, and API route files.

## Market

- **Web paths (15)**: `/`, `/search`, `/map`, `/listings/create`, `/listings/:id/video`, `/listings/:id`, `/sell`, `/offers`, `/saved`, `/favorites`, `/jobs`, `/my-listings`, `/my-drafts`, `/cart`, `/categories/:slug`
- **Mobile routes (12)**: `/`, `/cart`, `/favorites`, `/jobs`, `/listing/[id]`, `/map`, `/my-drafts`, `/my-listings`, `/offers`, `/search`, `/sell`, `/shop/[id]`
- **API route files (10)**:
  - `artifacts/api-server/src/routes/listings.ts`
  - `artifacts/api-server/src/routes/categories.ts`
  - `artifacts/api-server/src/routes/offers.ts`
  - `artifacts/api-server/src/routes/jobs.ts`
  - `artifacts/api-server/src/routes/favorites.ts`
  - `artifacts/api-server/src/routes/engagement.ts`
  - `artifacts/api-server/src/routes/comments.ts`
  - `artifacts/api-server/src/routes/global-search.ts`
  - `artifacts/api-server/src/routes/visual-search.ts`
  - `artifacts/api-server/src/routes/homeBanners.ts`

## Wholesale

- **Web paths (62)**: `/wholesale/admin/warehouses`, `/wholesale/admin/categories`, `/wholesale/admin/countries`, `/wholesale/admin/chats`, `/wholesale/admin/reports`, `/wholesale/admin/flags`, `/wholesale/seller/inventory`, `/wholesale/seller/drafts`, `/wholesale/seller/archived`, `/wholesale/seller/media`, `/wholesale/seller/tiers`, `/wholesale/seller/hours`, `/wholesale/seller/team`, `/wholesale/seller/analytics`, `/wholesale/seller/boost`, `/wholesale/seller/reviews`, `/wholesale/seller/documents`, `/wholesale/seller/availability`, `/wholesale/seller/profile`, `/wholesale/quotes/:id`, `/wholesale/seller/quotations`, `/wholesale/payments/:id`, `/wholesale/terms`, `/wholesale/orders/:id`, `/wholesale/orders`, `/wholesale/admin/commerce`, `/wholesale/inquiries/:id`, `/wholesale/deals`, `/wholesale/recent`, `/wholesale/compare`, `/wholesale/map`, `/wholesale/city/:city`, `/wholesale/featured`, `/wholesale/pickup`, `/wholesale/verification`, `/wholesale/disputes`, `/wholesale/blocked`, `/wholesale/admin/sellers`, `/wholesale/admin/products`, `/wholesale/admin`, `/wholesale/seller/products/:id/edit`, `/wholesale/seller/onboarding`, `/wholesale/seller/dashboard`, `/wholesale/seller/warehouse`, `/wholesale/seller/customers`, `/wholesale/seller/inquiries`, `/wholesale/seller/earnings`, `/wholesale/seller/settings`, `/wholesale/seller/plans`, `/wholesale/seller`, `/wholesale/stores/:id`, `/wholesale/warehouses`, `/wholesale/country/:code`, `/wholesale/categories/:slug`, `/wholesale/categories`, `/wholesale/favorites`, `/wholesale/inquiries`, `/wholesale/notifications`, `/wholesale/search`, `/wholesale/help`, `/wholesale/products/:id`, `/wholesale`
- **Mobile routes (61)**: `/wholesale`, `/wholesale/admin`, `/wholesale/admin/categories`, `/wholesale/admin/chats`, `/wholesale/admin/countries`, `/wholesale/admin/flags`, `/wholesale/admin/products`, `/wholesale/admin/reports`, `/wholesale/admin/sellers`, `/wholesale/admin/warehouses`, `/wholesale/blocked`, `/wholesale/categories`, `/wholesale/categories/[slug]`, `/wholesale/city/[city]`, `/wholesale/compare`, `/wholesale/country/[code]`, `/wholesale/deals`, `/wholesale/disputes`, `/wholesale/favorites`, `/wholesale/featured`, `/wholesale/help`, `/wholesale/inquiries`, `/wholesale/inquiries/[id]`, `/wholesale/map`, `/wholesale/notifications`, `/wholesale/orders`, `/wholesale/orders/[id]`, `/wholesale/payments/[id]`, `/wholesale/pickup`, `/wholesale/products/[id]`, `/wholesale/quotes/[id]`, `/wholesale/recent`, `/wholesale/search`, `/wholesale/seller`, `/wholesale/seller/analytics`, `/wholesale/seller/archived`, `/wholesale/seller/availability`, `/wholesale/seller/boost`, `/wholesale/seller/customers`, `/wholesale/seller/dashboard` … (+21 more)
- **API route files (2)**:
  - `artifacts/api-server/src/routes/wholesale.ts`
  - `artifacts/api-server/src/routes/wholesaleQuotes.ts`

## Restaurant

- **Web paths (23)**: `/restaurant/owner/food-safety`, `/restaurant/owner/identity`, `/restaurant/owner/reservations`, `/restaurant/owner/orders`, `/restaurant/owner/menu`, `/restaurant/owner/dishes`, `/restaurant/owner/settings`, `/restaurant/owner`, `/restaurant/add`, `/restaurant/my-reservations`, `/restaurant/my-orders`, `/restaurant/checkout`, `/restaurant/cart`, `/restaurant/favorites`, `/restaurant/discover`, `/restaurant/map`, `/restaurant/restaurants`, `/restaurant/food-trucks`, `/restaurant/home-kitchens`, `/restaurant/bakeries`, `/restaurant/catering`, `/restaurant/:id`, `/restaurant`
- **Mobile routes (23)**: `/restaurant`, `/restaurant/[id]`, `/restaurant/add`, `/restaurant/admin/countries`, `/restaurant/cart`, `/restaurant/category/[type]`, `/restaurant/checkout`, `/restaurant/discover`, `/restaurant/favorites`, `/restaurant/food-trucks`, `/restaurant/home-kitchens`, `/restaurant/map`, `/restaurant/my-orders`, `/restaurant/my-reservations`, `/restaurant/owner`, `/restaurant/owner/dishes`, `/restaurant/owner/food-safety`, `/restaurant/owner/identity`, `/restaurant/owner/menu`, `/restaurant/owner/orders`, `/restaurant/owner/reservations`, `/restaurant/owner/settings`, `/restaurant/restaurants`
- **API route files (1)**:
  - `artifacts/api-server/src/routes/restaurants.ts`

## Beauty

- **Web paths (24)**: `/beauty/center/:businessId/services`, `/beauty/center/:businessId/staff`, `/beauty/center/:businessId/calendar`, `/beauty/center/:businessId/portfolio`, `/beauty/center/:businessId/revenue`, `/beauty/center/:businessId/reviews`, `/beauty/center/:businessId/settings`, `/beauty/center/:businessId`, `/beauty/center`, `/beauty/onboarding`, `/beauty/my-appointments`, `/beauty/favorites`, `/beauty/booking/:id`, `/beauty/book/:id`, `/beauty/service/:id`, `/beauty/pro/:id`, `/beauty/discover`, `/beauty/map`, `/beauty/categories`, `/beauty/c/:slug`, `/beauty/studio`, `/beauty/barbershop`, `/beauty/:id`, `/beauty`
- **Mobile routes (20)**: `/beauty`, `/beauty/[id]`, `/beauty/barbershop`, `/beauty/book`, `/beauty/c/[slug]`, `/beauty/categories`, `/beauty/center`, `/beauty/center-calendar`, `/beauty/center-portfolio`, `/beauty/center-revenue`, `/beauty/center-reviews`, `/beauty/center-services`, `/beauty/center-settings`, `/beauty/center-staff`, `/beauty/discover`, `/beauty/favorites`, `/beauty/map`, `/beauty/my-appointments`, `/beauty/onboarding`, `/beauty/studio`
- **API route files (1)**:
  - `artifacts/api-server/src/routes/beauty.ts`

## Services

- **Web paths (31)**: `/services/center/:businessId/services`, `/services/center/:businessId/staff`, `/services/center/:businessId/calendar`, `/services/center/:businessId/portfolio`, `/services/center/:businessId/revenue`, `/services/center/:businessId/quotes`, `/services/center/:businessId/reviews`, `/services/center/:businessId/settings`, `/services/center/:businessId`, `/services/center`, `/services/onboarding`, `/services/my-bookings`, `/services/my-quotes`, `/services/favorites`, `/services/safety`, `/services/bookings/:id/pins`, `/services/booking/:id`, `/services/book/:id`, `/services/service/:id`, `/services/pro/:id`, `/services/discover`, `/services/map`, `/services/categories`, `/services/c/:slug`, `/services/studio`, `/services/barbershop`, `/services/digital/sell`, `/services/digital/:id`, `/services/digital`, `/services/:id`, `/services`
- **Mobile routes (30)**: `/services`, `/services/[id]`, `/services/barbershop`, `/services/book`, `/services/c/[slug]`, `/services/categories`, `/services/center`, `/services/center-calendar`, `/services/center-portfolio`, `/services/center-quotes`, `/services/center-revenue`, `/services/center-reviews`, `/services/center-services`, `/services/center-settings`, `/services/center-staff`, `/services/digital`, `/services/digital/[id]`, `/services/digital/sell`, `/services/discover`, `/services/favorites`, `/services/incident`, `/services/map`, `/services/my-bookings`, `/services/my-quotes`, `/services/onboarding`, `/services/pins`, `/services/quote`, `/services/safety`, `/services/studio`, `/services/verification`
- **API route files (3)**:
  - `artifacts/api-server/src/routes/services.ts`
  - `artifacts/api-server/src/routes/servicesSafety.ts`
  - `artifacts/api-server/src/routes/digitalServices.ts`

## Autoparts

- **Web paths (25)**: `/autoparts/merchant/edit-product/:id`, `/autoparts/merchant/add-product`, `/autoparts/add-product`, `/autoparts/merchant/inventory`, `/autoparts/merchant/:storeId/revenue`, `/autoparts/merchant/:storeId/reviews`, `/autoparts/merchant/edit`, `/autoparts/merchant`, `/autoparts/register/status`, `/autoparts/register`, `/autoparts/verification`, `/autoparts/orders/:id`, `/autoparts/orders`, `/autoparts/favorites`, `/autoparts/map`, `/autoparts/product/:id`, `/autoparts/store/:id`, `/autoparts/stores`, `/autoparts/categories`, `/autoparts/request`, `/autoparts/requests`, `/autoparts/garage`, `/autoparts/compatibility`, `/autoparts/scan-results`, `/autoparts`
- **Mobile routes (20)**: `/autoparts`, `/autoparts/[id]`, `/autoparts/add-product`, `/autoparts/categories`, `/autoparts/center`, `/autoparts/center-revenue`, `/autoparts/center-reviews`, `/autoparts/favorites`, `/autoparts/garage`, `/autoparts/inventory`, `/autoparts/map`, `/autoparts/offers`, `/autoparts/order/[id]`, `/autoparts/orders`, `/autoparts/product/[id]`, `/autoparts/register`, `/autoparts/request`, `/autoparts/status`, `/autoparts/stores`, `/autoparts/verification`
- **API route files (2)**:
  - `artifacts/api-server/src/routes/autoparts.ts`
  - `artifacts/api-server/src/routes/smartScan.ts`

## Music

- **Web paths (6)**: `/music`, `/music/upload`, `/music/earnings`, `/admin/music`, `/music/sponsored-ads`, `/music/play/:id`
- **Mobile routes (11)**: `/music`, `/music/earnings`, `/music/library`, `/music/now-playing`, `/music/play/[id]`, `/music/playlist/[id]`, `/music/playlists`, `/music/profile`, `/music/search`, `/music/sponsored-ads`, `/music/upload`
- **API route files (1)**:
  - `artifacts/api-server/src/routes/music.ts`

## Videos/TV

- **Web paths (8)**: `/videos/watch`, `/videos/favorites`, `/videos`, `/tv`, `/admin/tv`, `/admin/tv/programs/new`, `/admin/tv/programs/:id/edit`, `/videos/profile/:id`
- **Mobile routes (4)**: `/my-videos`, `/tv`, `/videos`, `/videos/watch`
- **API route files (5)**:
  - `artifacts/api-server/src/routes/videos.ts`
  - `artifacts/api-server/src/routes/tv.ts`
  - `artifacts/api-server/src/routes/videoProfile.ts`
  - `artifacts/api-server/src/routes/videoSaves.ts`
  - `artifacts/api-server/src/routes/adminVideos.ts`

## Boost

- **Web paths (10)**: `/booster/create`, `/booster/analytics`, `/boost-analytics/:boostId`, `/boost-analytics`, `/booster/audiences`, `/booster/help`, `/booster`, `/my-boosts`, `/boost/:listingId`, `/booster/media`
- **Mobile routes (4)**: `/boost`, `/boost-analytics`, `/boost-video`, `/my-boosts`
- **API route files (4)**:
  - `artifacts/api-server/src/routes/boost.ts`
  - `artifacts/api-server/src/routes/boostAnalytics.ts`
  - `artifacts/api-server/src/routes/boosterPro.ts`
  - `artifacts/api-server/src/routes/mediaReviews.ts`

## Messaging

- **Web paths (5)**: `/messages`, `/messages/:id`, `/support`, `/support/:id`, `/chatbot`
- **Mobile routes (5)**: `/chat/[id]`, `/chatbot`, `/inbox`, `/support`, `/support/[id]`
- **API route files (4)**:
  - `artifacts/api-server/src/routes/messages.ts`
  - `artifacts/api-server/src/routes/chatbot.ts`
  - `artifacts/api-server/src/routes/support.ts`
  - `artifacts/api-server/src/routes/presence.ts`

## Delivery

- **Web paths (9)**: `/driver/dashboard`, `/driver/status`, `/delivery/apply`, `/delivery/deliveries`, `/delivery/job/:id`, `/delivery/tracking/:id`, `/track/:trackingNumber`, `/track`, `/delivery/suspended`
- **Mobile routes (7)**: `/delivery-tracking`, `/delivery/apply`, `/delivery/deliveries`, `/delivery/job/[id]`, `/driver/dashboard`, `/track`, `/track/[trackingNumber]`
- **API route files (4)**:
  - `artifacts/api-server/src/routes/delivery.ts`
  - `artifacts/api-server/src/routes/shipping.ts`
  - `artifacts/api-server/src/routes/trackingCenter.ts`
  - `artifacts/api-server/src/routes/driverSelfie.ts`

## Admin

- **Web paths (54)**: `/manager`, `/admin/deliveries`, `/admin/driver-applications`, `/admin/agent-applications`, `/admin/operations`, `/admin/appeals`, `/admin/users`, `/admin/team`, `/admin/support`, `/admin/live-support`, `/admin/security`, `/admin/listings`, `/admin/reports`, `/admin/flagged`, `/admin/moderation`, `/admin`, `/admin/loans`, `/admin/fraud`, `/admin/vehicles`, `/admin/drivers/live`, `/admin/music`, `/admin/transactions`, `/admin/stripe-transactions`, `/admin/moncash-transactions`, `/admin/vip-subscriptions`, `/admin/tv`, `/admin/tv/programs/new`, `/admin/tv/programs/:id/edit`, `/admin/flex-card`, `/admin/broadcast`, `/admin/broadcast-sms`, `/admin/push-notifications`, `/admin/activity`, `/admin/actions`, `/admin/more`, `/admin/users/:id`, `/admin/international-business-documents`, `/admin/restaurants/countries`, `/admin/restaurants`, `/admin/beauty`, `/admin/services/live`, `/admin/services`, `/admin/ai`, `/admin/home-banners`, `/admin/system-health`, `/admin/emergency`, `/admin/search`, `/admin/mfa`, `/admin/finance`, `/admin/delivery/live`, `/admin/moderation/bulk`, `/admin/audit`, `/admin/autoparts`, `/admin/wholesale`
- **Mobile routes (7)**: `/admin`, `/admin/[module]`, `/admin/analytics`, `/admin/more`, `/admin/orders`, `/admin/payments`, `/admin/support/[id]`
- **API route files (7)**:
  - `artifacts/api-server/src/routes/admin.ts`
  - `artifacts/api-server/src/routes/adminOperations.ts`
  - `artifacts/api-server/src/routes/adminStripeTransactions.ts`
  - `artifacts/api-server/src/routes/adminAiControl.ts`
  - `artifacts/api-server/src/routes/reports.ts`
  - `artifacts/api-server/src/routes/fraud.ts`
  - `artifacts/api-server/src/routes/ai-guardian.ts`

## Payments

- **Web paths (12)**: `/wallet`, `/commission-promo`, `/referral`, `/referral/history`, `/wallet/history`, `/subscription`, `/checkout/success`, `/kyc`, `/wallet/transfer`, `/flex-card/repay`, `/bnpl`, `/wallet/agents`
- **Mobile routes (9)**: `/checkout`, `/commission-promo`, `/credit-score`, `/kyc`, `/loans`, `/referral`, `/referral/history`, `/stripe-checkout`, `/subscription`
- **API route files (19)**:
  - `artifacts/api-server/src/routes/wallet.ts`
  - `artifacts/api-server/src/routes/stripeCheckout.ts`
  - `artifacts/api-server/src/routes/stripeConnect.ts`
  - `artifacts/api-server/src/routes/payment-providers.ts`
  - `artifacts/api-server/src/routes/subscription.ts`
  - `artifacts/api-server/src/routes/transactions.ts`
  - `artifacts/api-server/src/routes/seller-payouts.ts`
  - `artifacts/api-server/src/routes/cashout.ts`
  - `artifacts/api-server/src/routes/transfers.ts`
  - `artifacts/api-server/src/routes/bnpl.ts`
  - `artifacts/api-server/src/routes/flex-card.ts`
  - `artifacts/api-server/src/routes/haiti-money.ts`
  - `artifacts/api-server/src/routes/moncash-pay.ts`
  - `artifacts/api-server/src/routes/moncash-otp.ts`
  - `artifacts/api-server/src/routes/fintech.ts`
  - `artifacts/api-server/src/routes/kyc.ts`
  - `artifacts/api-server/src/routes/referralDashboard.ts`
  - `artifacts/api-server/src/routes/referrals.ts`
  - `artifacts/api-server/src/routes/promoPurchaseCommissions.ts`

## Auth

- **Web paths (8)**: `/auth/login`, `/auth/login-phone`, `/login`, `/auth/register`, `/auth/forgot-password`, `/auth/suspended`, `/auth/set-new-password`, `/delete-account`
- **Mobile routes (4)**: `/auth/forgot-password`, `/auth/login`, `/auth/login-phone`, `/auth/register`
- **API route files (5)**:
  - `artifacts/api-server/src/routes/auth.ts`
  - `artifacts/api-server/src/routes/phone-otp.ts`
  - `artifacts/api-server/src/routes/recovery.ts`
  - `artifacts/api-server/src/routes/users.ts`
  - `artifacts/api-server/src/routes/userAddresses.ts`

## Unmapped / Cross-cutting API Route Files (36)

- `artifacts/api-server/src/routes/agents.ts`
- `artifacts/api-server/src/routes/analytics.ts`
- `artifacts/api-server/src/routes/androidSubscriptionMapping.ts`
- `artifacts/api-server/src/routes/audit.ts`
- `artifacts/api-server/src/routes/blocks.ts`
- `artifacts/api-server/src/routes/bridge.ts`
- `artifacts/api-server/src/routes/calculator.ts`
- `artifacts/api-server/src/routes/cardCancellation.ts`
- `artifacts/api-server/src/routes/credit-score.ts`
- `artifacts/api-server/src/routes/flexaAi.ts`
- `artifacts/api-server/src/routes/health.ts`
- `artifacts/api-server/src/routes/index.ts`
- `artifacts/api-server/src/routes/loans.ts`
- `artifacts/api-server/src/routes/locations.ts`
- `artifacts/api-server/src/routes/notifications.ts`
- `artifacts/api-server/src/routes/og.ts`
- `artifacts/api-server/src/routes/promo.ts`
- `artifacts/api-server/src/routes/push.ts`
- `artifacts/api-server/src/routes/ratings.ts`
- `artifacts/api-server/src/routes/returns.ts`
- `artifacts/api-server/src/routes/reviews.ts`
- `artifacts/api-server/src/routes/s3-upload.ts`
- `artifacts/api-server/src/routes/sellerAnalytics.ts`
- `artifacts/api-server/src/routes/sellerSalesDashboard.ts`
- `artifacts/api-server/src/routes/sellerSalesReport.ts`
- `artifacts/api-server/src/routes/sellerVerification.ts`
- `artifacts/api-server/src/routes/seo.ts`
- `artifacts/api-server/src/routes/sitemap.ts`
- `artifacts/api-server/src/routes/stats.ts`
- `artifacts/api-server/src/routes/storage.ts`
- `artifacts/api-server/src/routes/storeManager.ts`
- `artifacts/api-server/src/routes/tips.ts`
- `artifacts/api-server/src/routes/translation.ts`
- `artifacts/api-server/src/routes/vehicle-images.ts`
- `artifacts/api-server/src/routes/vehicle-verify.ts`
- `artifacts/api-server/src/routes/walletMonitor.ts`
