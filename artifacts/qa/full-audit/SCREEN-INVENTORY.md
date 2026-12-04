# Flexa Market native — full screen / route inventory

Audited: **2026-12-04** · Source tree: `artifacts/mobile/app/**/*.tsx` (Expo Router file-based routing).

## Prior references (QA)

| Source | Prior count / claim | Notes |
| --- | ---: | --- |
| `artifacts/qa/gallery84/inventory84.json` | **84** conceptual marketplace screens | Gallery QA map (includes non-route items: AuthGlobe component, push bootstrap, duplicate wallet top-up row). |
| `artifacts/qa/gallery84/RECONCILE84.md` | **84** screenshots (`01`–`84`) | Android gallery branch. |
| `artifacts/qa/audit236/INVENTORY.md` | **84** = all `app/**/*.tsx`; **81** route modules; **73** unique after **8** redirects | PR #236 reconciliation. |
| `artifacts/qa/parity84/REPORT.md` | **78** screens opened on emulator; **84** target | WebView parity still in progress for some flows. |

## Summary counts (this audit)

| Metric | Count |
| --- | ---: |
| Total `app/**/*.tsx` route/layout files | **94** |
| Layout files (`_layout.tsx`) | **3** |
| Redirect-only alias routes | **8** |
| `+not-found` | **1** |
| Non-layout route modules | **91** |
| Distinct route paths (excl. redirects & `+not-found`) | **82** |
| Implemented UI modules (native + hybrid + placeholder, excl. redirects & not-found) | **81** |
| **In-app WebView** (`react-native-webview` / `SafeWebView`) inside `app/` | **0** |
| **Hybrid** (native + system browser: `expo-web-browser`) | **2** |
| **Placeholder / deferred** standalone screens | **1** |

### Delta vs prior “84 screens”

- **File count +10** (94 vs 84): mainly **Flexa Control** split from a single `admin` screen into nested `/admin/*` stack (`_layout`, `index`, `orders`, `payments`, `analytics`, `more`, `[module]`), plus **`/wallet-card`**, **`/wallet-cashout`**, **`/delivery/job/[id]`**, and **`/listings/[id]`** web-style PDP alias.
- **Redirect aliases unchanged (8):** `/booster`, `/saved`, stack `/cart`, `/settings/videos`, `/profile/[id]`, `/delivery/apply`, `/delivery/deliveries`, `/driver/dashboard`.
- **`audit236` “missing native” `delivery/job/:id` is now present** at `delivery/job/[id].tsx`.
- **Gallery `inventory84.json` rows are product checkpoints**, not 1:1 with route files (e.g. AuthGlobe, push bootstrap, duplicate wallet rows).

### Redirect map

| From | To | File |
| --- | --- | --- |
| `/booster` | `/boost-video` | `artifacts/mobile/app/booster.tsx` |
| `/cart` | `/(tabs)/cart` | `artifacts/mobile/app/cart.tsx` |
| `/delivery/apply` | `/driver-apply` | `artifacts/mobile/app/delivery/apply.tsx` |
| `/delivery/deliveries` | `/driver-dashboard` | `artifacts/mobile/app/delivery/deliveries.tsx` |
| `/driver/dashboard` | `/driver-dashboard` | `artifacts/mobile/app/driver/dashboard.tsx` |
| `/profile/[id]` | `/shop/${id}` | `artifacts/mobile/app/profile/[id].tsx` |
| `/saved` | `/favorites` | `artifacts/mobile/app/saved.tsx` |
| `/settings/videos` | `/my-videos` | `artifacts/mobile/app/settings/videos.tsx` |

## Route table

| Route | File | Type | Module | Role | Notes |
| --- | --- | --- | --- | --- | --- |
| `(root stack)` | `artifacts/mobile/app/_layout.tsx` | layout | App shell | any | export `RootLayout` |
| `/(tabs)/*` | `artifacts/mobile/app/(tabs)/_layout.tsx` | layout | Tabs (bottom nav) | any | export `TabLayout` |
| `/admin/* (nested stack)` | `artifacts/mobile/app/admin/_layout.tsx` | layout | Admin / Flexa Control | staff (GET /admin/me via AdminControlContext) | export `AdminLayout` |
| `/` | `artifacts/mobile/app/(tabs)/index.tsx` | native | Tabs (bottom nav) | any | export `HomeTab` · country/marketplace gates possible |
| `/addresses` | `artifacts/mobile/app/addresses.tsx` | native | Buyer / commerce | signed-in | export `AddressesScreen` · country/marketplace gates possible |
| `/admin` | `artifacts/mobile/app/admin/index.tsx` | native | Admin / Flexa Control | staff (GET /admin/me via AdminControlContext) | export `AdminCommandCenter` |
| `/admin/[module]` | `artifacts/mobile/app/admin/[module].tsx` | native | Admin / Flexa Control | staff (GET /admin/me via AdminControlContext) | export `AdminModuleRoute` · params: module: string |
| `/admin/analytics` | `artifacts/mobile/app/admin/analytics.tsx` | native | Admin / Flexa Control | staff (GET /admin/me via AdminControlContext) | export `AdminAnalytics` |
| `/admin/more` | `artifacts/mobile/app/admin/more.tsx` | native | Admin / Flexa Control | staff (GET /admin/me via AdminControlContext), superadmin UI sections | export `AdminMore` |
| `/admin/orders` | `artifacts/mobile/app/admin/orders.tsx` | native | Admin / Flexa Control | staff (GET /admin/me via AdminControlContext) | export `AdminOrders` |
| `/admin/payments` | `artifacts/mobile/app/admin/payments.tsx` | native | Admin / Flexa Control | staff (GET /admin/me via AdminControlContext) | export `AdminPayments` |
| `/agents` | `artifacts/mobile/app/agents.tsx` | native | Finance | signed-in | export `AgentsScreen` |
| `/analytics` | `artifacts/mobile/app/analytics.tsx` | native | Seller / promos | signed-in | export `AnalyticsScreen` |
| `/auth/forgot-password` | `artifacts/mobile/app/auth/forgot-password.tsx` | native | Auth | guest | export `ForgotPasswordScreen` |
| `/auth/login` | `artifacts/mobile/app/auth/login.tsx` | native | Auth | guest | export `LoginRoute` |
| `/auth/login-phone` | `artifacts/mobile/app/auth/login-phone.tsx` | native | Auth | guest | export `LoginPhoneScreen` |
| `/auth/register` | `artifacts/mobile/app/auth/register.tsx` | native | Auth | guest | export `RegisterRoute` |
| `/bnpl` | `artifacts/mobile/app/bnpl.tsx` | native | Finance | any | export `BnplScreen` |
| `/boost` | `artifacts/mobile/app/boost.tsx` | native | Seller / promos | seller | export `BoostScreen` · params: listingId?: string · Android: some purchases/deposits policy-blocked · country/marketplace gates possible |
| `/boost-analytics` | `artifacts/mobile/app/boost-analytics.tsx` | native | Seller / promos | seller | export `BoostAnalyticsScreen` |
| `/boost-video` | `artifacts/mobile/app/boost-video.tsx` | native | Seller / promos | seller | export `BoostVideoScreen` · params: renewBoostId?: string; listingId?: string; videoUrl?: string; title?: string; plan?: string; budget?: string; · country/marketplace gates possible |
| `/calculator` | `artifacts/mobile/app/calculator.tsx` | native | Content & utilities | any | export `CalculatorScreen` |
| `/cart` | `artifacts/mobile/app/(tabs)/cart.tsx` | native | Tabs (bottom nav) | any | export `CartScreen` · country/marketplace gates possible |
| `/chat/[id]` | `artifacts/mobile/app/chat/[id].tsx` | native | Messaging & support | signed-in | export `ChatThreadScreen` · params: id: string |
| `/chatbot` | `artifacts/mobile/app/chatbot.tsx` | native | Messaging & support | any | export `ChatbotScreen` |
| `/checkout` | `artifacts/mobile/app/checkout.tsx` | native | Buyer / commerce | signed-in | export `CheckoutScreen` · params: ids?: string · country/marketplace gates possible |
| `/checkout-success` | `artifacts/mobile/app/checkout-success.tsx` | native | Buyer / commerce | any | export `CheckoutSuccessScreen` · params: orders?: string; deliveryTotal?: string; |
| `/commission-promo` | `artifacts/mobile/app/commission-promo.tsx` | native | Finance | seller | export `CommissionPromoScreen` |
| `/credit-score` | `artifacts/mobile/app/credit-score.tsx` | native | Finance | signed-in | export `CreditScoreScreen` |
| `/delete-account` | `artifacts/mobile/app/delete-account.tsx` | native | Account & settings | signed-in | export `DeleteAccountScreen` |
| `/delivery-tracking` | `artifacts/mobile/app/delivery-tracking.tsx` | native | Driver & delivery | any | export `DeliveryTrackingScreen` · params: id: string · formerly WebView; now native |
| `/delivery/job/[id]` | `artifacts/mobile/app/delivery/job/[id].tsx` | native | Driver & delivery | driver (+ Haiti applicant) | export `DriverJobDetailScreen` · params: id: string |
| `/driver-apply` | `artifacts/mobile/app/driver-apply.tsx` | native | Driver & delivery | driver (+ Haiti applicant) | export `DriverApplyScreen` |
| `/driver-dashboard` | `artifacts/mobile/app/driver-dashboard.tsx` | native | Driver & delivery | driver (+ Haiti applicant) | export `DriverDashboardScreen` |
| `/edit-profile` | `artifacts/mobile/app/edit-profile.tsx` | native | Account & settings | signed-in | export `EditProfileScreen` · country/marketplace gates possible |
| `/esim` | `artifacts/mobile/app/esim.tsx` | placeholder | Content & utilities | any | export `EsimDeferredScreen` |
| `/favorites` | `artifacts/mobile/app/favorites.tsx` | native | Buyer / commerce | signed-in | export `FavoritesScreen` · country/marketplace gates possible |
| `/flex-card-repay` | `artifacts/mobile/app/flex-card-repay.tsx` | native | Finance | signed-in | export `FlexCardRepayScreen` |
| `/help-center` | `artifacts/mobile/app/help-center.tsx` | native | Content & utilities | any | export `HelpCenterScreen` |
| `/inbox` | `artifacts/mobile/app/(tabs)/inbox.tsx` | native | Tabs (bottom nav) | signed-in | export `InboxTab` |
| `/jobs` | `artifacts/mobile/app/jobs.tsx` | native | Content & utilities | signed-in | export `JobsScreen` |
| `/kyc` | `artifacts/mobile/app/kyc.tsx` | native | Account & settings | signed-in | export `KycScreen` |
| `/language-picker` | `artifacts/mobile/app/language-picker.tsx` | native | Account & settings | any | export `LanguagePickerScreen` |
| `/leaderboard` | `artifacts/mobile/app/leaderboard.tsx` | native | Content & utilities | any | export `LeaderboardScreen` |
| `/legal/[slug]` | `artifacts/mobile/app/legal/[slug].tsx` | native | Content & utilities | any | export `LegalSlugScreen` · params: slug: string |
| `/listing/[id]` | `artifacts/mobile/app/listing/[id].tsx` | native | Buyer / commerce | any | export `ListingDetailScreen` · params: id?: string \| string[] · country/marketplace gates possible |
| `/listings/[id]` | `artifacts/mobile/app/listings/[id].tsx` | native | Buyer / commerce | any | dynamic: id · re-export alias (same UI as sibling route) |
| `/loans` | `artifacts/mobile/app/loans.tsx` | native | Finance | signed-in | export `LoansScreen` |
| `/manager` | `artifacts/mobile/app/manager.tsx` | native | Seller / promos | store manager | export `ManagerScreen` |
| `/music` | `artifacts/mobile/app/music.tsx` | native | Content & utilities | any | export `MusicScreen` |
| `/my-boosts` | `artifacts/mobile/app/my-boosts.tsx` | native | Seller / promos | seller | export `MyBoostsScreen` |
| `/my-drafts` | `artifacts/mobile/app/my-drafts.tsx` | native | Seller / promos | seller | export `MyDraftsScreen` |
| `/my-listings` | `artifacts/mobile/app/my-listings.tsx` | native | Seller / promos | seller | export `MyListingsScreen` · country/marketplace gates possible |
| `/my-videos` | `artifacts/mobile/app/my-videos.tsx` | native | Seller / promos | seller | export `MyVideosScreen` |
| `/notifications` | `artifacts/mobile/app/notifications.tsx` | native | Messaging & support | signed-in | export `NotificationsScreen` |
| `/offers` | `artifacts/mobile/app/offers.tsx` | native | Seller / promos | signed-in | export `OffersScreen` |
| `/orders` | `artifacts/mobile/app/orders.tsx` | native | Buyer / commerce | signed-in | export `OrdersScreen` |
| `/orders/[id]` | `artifacts/mobile/app/orders/[id].tsx` | native | Buyer / commerce | signed-in | export `OrderDetailScreen` · params: id: string |
| `/profile` | `artifacts/mobile/app/(tabs)/profile.tsx` | native | Tabs (bottom nav) | any | export `ProfileTab` · country/marketplace gates possible |
| `/sales` | `artifacts/mobile/app/sales.tsx` | native | Seller / promos | seller | export `SalesScreen` |
| `/search` | `artifacts/mobile/app/(tabs)/search.tsx` | native | Tabs (bottom nav) | any | export `CategoriesTab` · params: category?: string; q?: string; boosted?: string · country/marketplace gates possible |
| `/sell` | `artifacts/mobile/app/sell.tsx` | native | Seller / promos | seller | export `SellScreen` · country/marketplace gates possible |
| `/sell-edit/[id]` | `artifacts/mobile/app/sell-edit/[id].tsx` | native | Seller / promos | seller | export `SellEditScreen` · params: id: string · country/marketplace gates possible |
| `/settings` | `artifacts/mobile/app/settings.tsx` | native | Account & settings | any | export `SettingsScreen` · country/marketplace gates possible |
| `/settings/help` | `artifacts/mobile/app/settings/help.tsx` | native | Account & settings | any | export `SettingsHelpScreen` |
| `/settings/notifications` | `artifacts/mobile/app/settings/notifications.tsx` | native | Messaging & support | signed-in | export `SettingsNotificationsScreen` |
| `/settings/payments` | `artifacts/mobile/app/settings/payments.tsx` | native | Account & settings | signed-in | export `SettingsPaymentsScreen` |
| `/settings/privacy` | `artifacts/mobile/app/settings/privacy.tsx` | native | Account & settings | signed-in | export `SettingsPrivacyScreen` |
| `/settings/security` | `artifacts/mobile/app/settings/security.tsx` | native | Account & settings | signed-in | export `SettingsSecurityScreen` |
| `/shop/[id]` | `artifacts/mobile/app/shop/[id].tsx` | native | Buyer / commerce | any | export `ShopScreen` · params: id: string |
| `/stripe-checkout` | `artifacts/mobile/app/stripe-checkout.tsx` | hybrid | Finance | signed-in | export `StripeCheckoutScreen` · params: listingId?: string; canceled?: string; · country/marketplace gates possible |
| `/subscription` | `artifacts/mobile/app/subscription.tsx` | native | Finance | signed-in | export `SubscriptionScreen` · Android: some purchases/deposits policy-blocked |
| `/support` | `artifacts/mobile/app/support.tsx` | native | Messaging & support | signed-in | export `SupportListScreen` |
| `/support/[id]` | `artifacts/mobile/app/support/[id].tsx` | native | Messaging & support | signed-in | export `SupportThreadScreen` · params: id: string |
| `/track` | `artifacts/mobile/app/track.tsx` | native | Buyer / commerce | any | export `TrackScreen` |
| `/track/[trackingNumber]` | `artifacts/mobile/app/track/[trackingNumber].tsx` | native | Buyer / commerce | any | export `TrackDetailScreen` · params: trackingNumber: string |
| `/tv` | `artifacts/mobile/app/tv.tsx` | native | Content & utilities | any | export `TvScreen` |
| `/videos` | `artifacts/mobile/app/videos.tsx` | native | Seller / promos | any | export `VideosScreen` · params: tab?: string · country/marketplace gates possible |
| `/videos/watch` | `artifacts/mobile/app/videos/watch.tsx` | native | Seller / promos | any | export `VideoWatchScreen` · params: id?: string; videoUrl?: string; title?: string; thumb?: string; sellerId?: string; isVideoOnly?: string; autoplay?: string; · country/marketplace gates possible |
| `/wallet` | `artifacts/mobile/app/wallet.tsx` | native | Finance | signed-in, superadmin UI sections | export `WalletScreen` · params: tab?: string · Android: some purchases/deposits policy-blocked · country/marketplace gates possible |
| `/wallet-card` | `artifacts/mobile/app/wallet-card.tsx` | native | Finance | signed-in | export `WalletCardScreen` |
| `/wallet-cashout` | `artifacts/mobile/app/wallet-cashout.tsx` | native | Finance | any | export `WalletCashoutScreen` · Android: some purchases/deposits policy-blocked · country/marketplace gates possible |
| `/wallet-history` | `artifacts/mobile/app/wallet-history.tsx` | native | Finance | signed-in | export `WalletHistoryScreen` |
| `/wallet-transfer` | `artifacts/mobile/app/wallet-transfer.tsx` | native | Finance | signed-in | export `WalletTransferScreen` · country/marketplace gates possible |
| `/website` | `artifacts/mobile/app/website.tsx` | hybrid | Content & utilities | any | export `WebsiteScreen` |
| `+not-found` | `artifacts/mobile/app/+not-found.tsx` | native | App shell | any | export `NotFoundScreen` |
| `/booster` | `artifacts/mobile/app/booster.tsx` | redirect | Seller / promos | seller | export `BoosterRedirect` · redirect → `/boost-video` |
| `/cart` | `artifacts/mobile/app/cart.tsx` | redirect | Buyer / commerce | any | export `CartRedirect` · redirect → `/(tabs)/cart` |
| `/delivery/apply` | `artifacts/mobile/app/delivery/apply.tsx` | redirect | Driver & delivery | any | export `DeliveryApplyRedirect` · redirect → `/driver-apply` |
| `/delivery/deliveries` | `artifacts/mobile/app/delivery/deliveries.tsx` | redirect | Driver & delivery | any | export `DeliveryDeliveriesRedirect` · redirect → `/driver-dashboard` |
| `/driver/dashboard` | `artifacts/mobile/app/driver/dashboard.tsx` | redirect | Driver & delivery | driver (+ Haiti applicant) | export `DriverDashboardAliasRedirect` · redirect → `/driver-dashboard` |
| `/profile/[id]` | `artifacts/mobile/app/profile/[id].tsx` | redirect | Account & settings | any | export `ProfileIdRedirect` · redirect → `/shop/${id}` · params: id: string |
| `/saved` | `artifacts/mobile/app/saved.tsx` | redirect | Buyer / commerce | any | export `SavedRedirect` · redirect → `/favorites` |
| `/settings/videos` | `artifacts/mobile/app/settings/videos.tsx` | redirect | Seller / promos | any | export `SettingsVideosRedirect` · redirect → `/my-videos` |

## Major modal / sheet / overlay workflows (outside `app/` route files)

| Component | Path | Kind | User-facing workflow |
| --- | --- | --- | --- |
| AppDrawer | `artifacts/mobile/components/shell/AppDrawer.tsx` | Drawer overlay | Primary navigation shell (shop, wallet, seller, driver, admin links). |
| BoostAdOverlayHost | `artifacts/mobile/components/BoostAdOverlay.tsx` | Global interstitial | Timed promo video → navigates to `/videos/watch`. |
| ListingEditor (picker modal) | `artifacts/mobile/components/seller/ListingEditor.tsx` | RN `Modal` | Sell/edit listing: category & attribute picker sheet. |
| RegisterScreen modals | `artifacts/mobile/screens/auth/RegisterScreen.tsx` | RN `Modal` | Signup: legal/terms acknowledgment sheets (used by `/auth/register`). |
| PushBootstrap | `artifacts/mobile/components/PushBootstrap.tsx` | Headless bootstrap | FCM/deep-link routing (gallery item “smart notifications”). |
| SafeWebView | `artifacts/mobile/components/SafeWebView.tsx` | WebView wrapper | Legacy shell helper — **not** used by Expo Router screens (see `App.tsx` legacy entry). |
| NativePlaceholder | `artifacts/mobile/components/NativePlaceholder.tsx` | Placeholder panel | Policy-safe “not available” panel pattern (not a current route). |

### In-route `Modal` / sheet UI (implemented inside screen files)

| Screen route | Workflow |
| --- | --- |
| `/wallet` | QR display, gift-card redeem, transaction detail modals |
| `/listing/[id]` | Fullscreen image gallery modal |
| `/offers` | Counter-offer modal |
| `/addresses` | Address editor modal |
| `/settings` | Marketplace country picker modal |
| `/support` | New ticket compose modal |
| `/driver-apply` | Zone picker modal (Haiti departments/communes) |
| `/(tabs)/cart` | Quantity adjuster bottom sheet (non-Modal `View`) |

## Legacy / non-router entry

- `artifacts/mobile/App.tsx` — **legacy WebView shell** (not Expo Router entry). Documented for parity context only.

## Method

1. Enumerated all `*.tsx` under `artifacts/mobile/app/`.
2. Derived Expo Router paths (route groups `(tabs)` hidden; `admin/index` → `/admin`; dynamic `[param]` segments preserved).
3. Classified types by static analysis: `Redirect`, `react-native-webview`, `expo-web-browser`, deferred copy, default export name, `useLocalSearchParams`, auth redirect to `/auth/login`, admin staff context.
4. Cross-checked `artifacts/qa/gallery84`, `parity84`, and `audit236` inventories.
