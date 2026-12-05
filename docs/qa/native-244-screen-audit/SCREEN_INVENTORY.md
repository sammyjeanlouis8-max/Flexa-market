# Native screen inventory (`artifacts/mobile/app`)

**Generated:** 2026-12-05T09:10:51Z (UTC)

## Summary

| Metric | Count |
|--------|------:|
| Total route `.tsx` files | 254 |
| Screens (excludes `_layout.tsx`) | 246 |
| Layout files | 8 |
| Obsolete-flagged screens | 1 |

### Screens by module

| Module | Screens |
|--------|--------:|
| account | 19 |
| admin | 10 |
| auth | 5 |
| autoparts | 14 |
| beauty | 16 |
| boost | 5 |
| delivery | 4 |
| driver | 4 |
| market | 22 |
| messaging | 3 |
| misc | 17 |
| music | 9 |
| restaurant | 22 |
| services | 28 |
| settings | 8 |
| tv | 1 |
| videos | 2 |
| wholesale | 57 |

## Layouts (`_layout.tsx`)

| layoutId | Route | sourceFile | Module | Flags |
|---------:|-------|------------|--------|-------|
| 1 | `/(tabs)/_layout` | `app/(tabs)/_layout.tsx` | market | — |
| 2 | `/_layout` | `app/_layout.tsx` | misc | — |
| 3 | `/admin/_layout` | `app/admin/_layout.tsx` | admin | gated_role |
| 4 | `/autoparts/_layout` | `app/autoparts/_layout.tsx` | autoparts | — |
| 5 | `/beauty/_layout` | `app/beauty/_layout.tsx` | beauty | — |
| 6 | `/restaurant/_layout` | `app/restaurant/_layout.tsx` | restaurant | — |
| 7 | `/services/_layout` | `app/services/_layout.tsx` | services | — |
| 8 | `/wholesale/_layout` | `app/wholesale/_layout.tsx` | wholesale | — |

## Duplicate / alias route pairs

- `/login` ↔ `/auth/login`
- `/saved` ↔ `/favorites`
- `/driver-dashboard` ↔ `/driver/dashboard`
- `/cart` ↔ `/(tabs)/cart`
- `/listings/[id]` ↔ `/listing/[id]`
- `/profile/[id]` ↔ `/shop/[id]`
- `/music` ↔ `/(tabs)/music`
- `/sell` ↔ `/(tabs)/sell`
- `/settings/identity` ↔ `/kyc`
- `/settings/videos` ↔ `/my-videos`
- `/favorites` ↔ `/wholesale/favorites`
- `/favorites` ↔ `/restaurant/favorites`
- `/favorites` ↔ `/services/favorites`
- `/driver-apply` ↔ `/delivery/apply`

## Content scan

- **empty_onPress**: `/music/playlist/[id]`
- **placeholder** (NativePlaceholder / coming soon / not available): 3 routes

## Screen index

| id | Route | Name | Module | Role | Flags |
|---:|-------|------|--------|------|-------|
| 1 | `/(tabs)/cart` | Cart | market | buyer | duplicate_suspect |
| 2 | `/(tabs)/inbox` | Inbox | messaging | any_auth | gated_auth |
| 3 | `/(tabs)` | Home (Tabs) | market | buyer | gated_role |
| 4 | `/(tabs)/music` | Music | market | buyer | duplicate_suspect |
| 5 | `/(tabs)/profile` | Profile | market | buyer | — |
| 6 | `/(tabs)/search` | Search | market | guest | — |
| 7 | `/(tabs)/sell` | Sell | market | seller | duplicate_suspect, gated_auth |
| 8 | `/+not-found` | Not Found | misc | guest | — |
| 9 | `/addresses` | Addresses | account | any_auth | gated_auth |
| 10 | `/admin/[module]` | Admin Module | admin | admin | gated_role |
| 11 | `/admin/analytics` | Analytics | admin | admin | gated_role |
| 12 | `/admin` | Admin Home | admin | admin | gated_role |
| 13 | `/admin/more` | More | admin | superadmin | gated_role |
| 14 | `/admin/orders` | Orders | admin | admin | gated_role |
| 15 | `/admin/payments` | Payments | admin | admin | gated_role |
| 16 | `/admin/support/[id]` | Support Id | admin | support | gated_role |
| 17 | `/admin-hub-OLD` | Admin Hub (Obsolete) | admin | admin | gated_auth, gated_role, obsolete |
| 18 | `/admin-moderation` | Admin Moderation | admin | admin | gated_auth, gated_role |
| 19 | `/admin-reports` | Admin Reports | admin | admin | gated_auth, gated_role |
| 20 | `/agents` | Agents | misc | guest | duplicate_suspect |
| 21 | `/analytics` | Analytics | misc | any_auth | gated_auth |
| 22 | `/auth/forgot-password` | Forgot Password | auth | guest | — |
| 23 | `/auth/login-phone` | Login Phone | auth | guest | — |
| 24 | `/auth/login` | Login | auth | guest | duplicate_suspect |
| 25 | `/auth/register` | Register | auth | guest | — |
| 26 | `/autoparts/[id]` | Autoparts Id | autoparts | guest | — |
| 27 | `/autoparts/add-product` | Add Product | autoparts | seller | — |
| 28 | `/autoparts/categories` | Categories | autoparts | guest | — |
| 29 | `/autoparts/center` | Center | autoparts | seller | gated_role |
| 30 | `/autoparts/garage` | Garage | autoparts | guest | — |
| 31 | `/autoparts` | Autoparts Home | autoparts | guest | placeholder |
| 32 | `/autoparts/inventory` | Inventory | autoparts | seller | — |
| 33 | `/autoparts/offers` | Offers | autoparts | seller | — |
| 34 | `/autoparts/product/[id]` | Product Id | autoparts | buyer | — |
| 35 | `/autoparts/register` | Register | autoparts | seller | — |
| 36 | `/autoparts/request` | Request | autoparts | guest | — |
| 37 | `/autoparts/status` | Status | autoparts | guest | — |
| 38 | `/autoparts/stores` | Stores | autoparts | guest | — |
| 39 | `/autoparts/verification` | Verification | autoparts | guest | — |
| 40 | `/beauty/[id]` | Beauty Id | beauty | buyer | — |
| 41 | `/beauty/barbershop` | Barbershop | beauty | guest | duplicate_suspect |
| 42 | `/beauty/book` | Book | beauty | buyer | — |
| 43 | `/beauty/c/[slug]` | C Slug | beauty | guest | — |
| 44 | `/beauty/categories` | Categories | beauty | guest | — |
| 45 | `/beauty/center-calendar` | Center Calendar | beauty | provider | gated_role |
| 46 | `/beauty/center-portfolio` | Center Portfolio | beauty | provider | gated_role |
| 47 | `/beauty/center-services` | Center Services | beauty | provider | gated_role |
| 48 | `/beauty/center-settings` | Center Settings | beauty | provider | gated_role |
| 49 | `/beauty/center-staff` | Center Staff | beauty | provider | gated_role |
| 50 | `/beauty/center` | Center | beauty | provider | gated_role |
| 51 | `/beauty/discover` | Discover | beauty | guest | — |
| 52 | `/beauty` | Beauty Home | beauty | buyer | — |
| 53 | `/beauty/my-appointments` | My Appointments | beauty | guest | — |
| 54 | `/beauty/onboarding` | Onboarding | beauty | buyer | — |
| 55 | `/beauty/studio` | Studio | beauty | guest | duplicate_suspect |
| 56 | `/bnpl` | Bnpl | account | guest | duplicate_suspect |
| 57 | `/boost-analytics` | Boost Analytics | boost | any_auth | gated_auth |
| 58 | `/boost-video` | Boost Video | boost | any_auth | gated_auth |
| 59 | `/boost` | Boost | boost | any_auth | gated_auth |
| 60 | `/booster` | Booster | boost | guest | duplicate_suspect |
| 61 | `/calculator` | Calculator | misc | buyer | — |
| 62 | `/cart` | Cart | market | guest | duplicate_suspect |
| 63 | `/chat/[id]` | Chat Id | messaging | any_auth | gated_auth |
| 64 | `/chatbot` | Chatbot | messaging | buyer | — |
| 65 | `/checkout-success` | Checkout Success | market | guest | — |
| 66 | `/checkout` | Checkout | market | buyer | — |
| 67 | `/commission-promo` | Commission Promo | misc | any_auth | gated_auth |
| 68 | `/credit-score` | Credit Score | account | any_auth | gated_auth |
| 69 | `/delete-account` | Delete Account | account | any_auth | gated_auth |
| 70 | `/delivery/apply` | Apply | delivery | driver | duplicate_suspect |
| 71 | `/delivery/deliveries` | Deliveries | delivery | driver | duplicate_suspect |
| 72 | `/delivery/job/[id]` | Job Id | delivery | driver | gated_auth |
| 73 | `/delivery-tracking` | Delivery Tracking | delivery | guest | — |
| 74 | `/driver/dashboard` | Dashboard | driver | driver | duplicate_suspect |
| 75 | `/driver-apply` | Driver Apply | driver | driver | duplicate_suspect, gated_auth |
| 76 | `/driver-dashboard` | Driver Dashboard | driver | driver | duplicate_suspect, gated_auth |
| 77 | `/driver-job` | Driver Job | driver | driver | gated_auth |
| 78 | `/edit-profile` | Edit Profile | account | any_auth | gated_auth |
| 79 | `/esim` | Esim | misc | guest | placeholder |
| 80 | `/favorites` | Favorites | market | any_auth | duplicate_suspect, gated_auth |
| 81 | `/flex-card-repay` | Flex Card Repay | account | guest | duplicate_suspect |
| 82 | `/help-center` | Help Center | account | guest | — |
| 83 | `/jobs` | Jobs | misc | any_auth | gated_auth |
| 84 | `/kyc` | Kyc | account | any_auth | duplicate_suspect, gated_auth |
| 85 | `/language-picker` | Language Picker | misc | guest | — |
| 86 | `/leaderboard` | Leaderboard | misc | buyer | — |
| 87 | `/legal/[slug]` | Legal Slug | misc | guest | — |
| 88 | `/listing/[id]` | Listing Id | market | buyer | duplicate_suspect |
| 89 | `/listings/[id]` | Listings Id | market | guest | duplicate_suspect |
| 90 | `/loans` | Loans | account | any_auth | gated_auth |
| 91 | `/login` | Login | auth | guest | duplicate_suspect, gated_auth |
| 92 | `/manager` | Manager | misc | any_auth | gated_auth |
| 93 | `/music/library` | Library | music | guest | — |
| 94 | `/music/now-playing` | Now Playing | music | buyer | — |
| 95 | `/music/playlist/[id]` | Playlist Id | music | guest | empty_onPress |
| 96 | `/music/playlists` | Playlists | music | guest | placeholder |
| 97 | `/music/profile` | Profile | music | buyer | — |
| 98 | `/music/search` | Search | music | guest | — |
| 99 | `/music/sponsored-ads` | Sponsored Ads | music | guest | — |
| 100 | `/music/upload` | Upload | music | buyer | — |
| 101 | `/music` | Music | music | guest | duplicate_suspect |
| 102 | `/my-boosts` | My Boosts | boost | any_auth | gated_auth |
| 103 | `/my-drafts` | My Drafts | market | seller | gated_auth |
| 104 | `/my-listings` | My Listings | market | seller | gated_auth |
| 105 | `/my-videos` | My Videos | misc | any_auth | duplicate_suspect, gated_auth |
| 106 | `/notifications` | Notifications | account | any_auth | gated_auth |
| 107 | `/offers` | Offers | market | any_auth | gated_auth |
| 108 | `/orders/[id]` | Orders Id | market | any_auth | gated_auth |
| 109 | `/orders` | Orders | market | any_auth | gated_auth |
| 110 | `/profile/[id]` | Profile Id | account | guest | duplicate_suspect |
| 111 | `/restaurant/[id]` | Restaurant Id | restaurant | guest | — |
| 112 | `/restaurant/add` | Add | restaurant | buyer | — |
| 113 | `/restaurant/admin/countries` | Countries | restaurant | guest | — |
| 114 | `/restaurant/cart` | Cart | restaurant | guest | — |
| 115 | `/restaurant/category/[type]` | Category Type | restaurant | guest | — |
| 116 | `/restaurant/checkout` | Checkout | restaurant | buyer | — |
| 117 | `/restaurant/discover` | Discover | restaurant | guest | — |
| 118 | `/restaurant/favorites` | Favorites | restaurant | guest | duplicate_suspect |
| 119 | `/restaurant/food-trucks` | Food Trucks | restaurant | guest | duplicate_suspect |
| 120 | `/restaurant/home-kitchens` | Home Kitchens | restaurant | guest | duplicate_suspect |
| 121 | `/restaurant` | Restaurant Home | restaurant | guest | — |
| 122 | `/restaurant/my-orders` | My Orders | restaurant | guest | — |
| 123 | `/restaurant/my-reservations` | My Reservations | restaurant | guest | — |
| 124 | `/restaurant/owner/dishes` | Dishes | restaurant | restaurant_owner | gated_role |
| 125 | `/restaurant/owner/food-safety` | Food Safety | restaurant | restaurant_owner | gated_role |
| 126 | `/restaurant/owner/identity` | Identity | restaurant | restaurant_owner | gated_role |
| 127 | `/restaurant/owner/menu` | Menu | restaurant | restaurant_owner | gated_role |
| 128 | `/restaurant/owner/orders` | Orders | restaurant | restaurant_owner | gated_role |
| 129 | `/restaurant/owner/reservations` | Reservations | restaurant | restaurant_owner | gated_role |
| 130 | `/restaurant/owner/settings` | Settings | restaurant | restaurant_owner | gated_role |
| 131 | `/restaurant/owner` | Owner | restaurant | restaurant_owner | gated_role |
| 132 | `/restaurant/restaurants` | Restaurants | restaurant | guest | duplicate_suspect |
| 133 | `/sales` | Sales | market | seller | gated_auth |
| 134 | `/saved` | Saved | market | guest | duplicate_suspect |
| 135 | `/sell-edit/[id]` | Sell Edit Id | market | seller | gated_auth |
| 136 | `/sell` | Sell | market | seller | duplicate_suspect, gated_auth |
| 137 | `/services/[id]` | Services Id | services | buyer | — |
| 138 | `/services/barbershop` | Barbershop | services | guest | duplicate_suspect |
| 139 | `/services/book` | Book | services | buyer | — |
| 140 | `/services/c/[slug]` | C Slug | services | guest | — |
| 141 | `/services/categories` | Categories | services | guest | — |
| 142 | `/services/center-calendar` | Center Calendar | services | provider | gated_role |
| 143 | `/services/center-portfolio` | Center Portfolio | services | provider | gated_role |
| 144 | `/services/center-revenue` | Center Revenue | services | provider | gated_role |
| 145 | `/services/center-reviews` | Center Reviews | services | provider | gated_role |
| 146 | `/services/center-services` | Center Services | services | provider | gated_role |
| 147 | `/services/center-settings` | Center Settings | services | provider | gated_role |
| 148 | `/services/center-staff` | Center Staff | services | provider | gated_role |
| 149 | `/services/center` | Center | services | provider | gated_role |
| 150 | `/services/digital/[id]` | Digital Id | services | guest | — |
| 151 | `/services/digital` | Digital Home | services | guest | — |
| 152 | `/services/digital/sell` | Sell | services | seller | — |
| 153 | `/services/discover` | Discover | services | guest | — |
| 154 | `/services/favorites` | Favorites | services | guest | duplicate_suspect |
| 155 | `/services/incident` | Incident | services | buyer | — |
| 156 | `/services` | Services Home | services | buyer | — |
| 157 | `/services/map` | Map | services | guest | duplicate_suspect |
| 158 | `/services/my-bookings` | My Bookings | services | guest | — |
| 159 | `/services/onboarding` | Onboarding | services | buyer | — |
| 160 | `/services/pins` | Pins | services | buyer | — |
| 161 | `/services/quote` | Quote | services | guest | — |
| 162 | `/services/safety` | Safety | services | buyer | — |
| 163 | `/services/studio` | Studio | services | guest | duplicate_suspect |
| 164 | `/services/verification` | Verification | services | guest | — |
| 165 | `/settings/help` | Help | settings | guest | — |
| 166 | `/settings/identity` | Identity | settings | guest | duplicate_suspect |
| 167 | `/settings/notifications` | Notifications | settings | any_auth | gated_auth |
| 168 | `/settings/payments` | Payments | settings | any_auth | gated_auth |
| 169 | `/settings/privacy` | Privacy | settings | any_auth | gated_auth |
| 170 | `/settings/security` | Security | settings | any_auth | gated_auth |
| 171 | `/settings/videos` | Videos | settings | guest | duplicate_suspect |
| 172 | `/settings` | Settings | settings | guest | — |
| 173 | `/shop/[id]` | Shop Id | market | buyer | duplicate_suspect |
| 174 | `/smart-scan` | Smart Scan | misc | guest | — |
| 175 | `/stripe-checkout` | Stripe Checkout | misc | any_auth | gated_auth |
| 176 | `/subscription` | Subscription | account | any_auth | gated_auth |
| 177 | `/support/[id]` | Support Id | account | any_auth | gated_auth |
| 178 | `/support` | Support | account | any_auth | gated_auth |
| 179 | `/track/[trackingNumber]` | Track Trackingnumber | misc | guest | — |
| 180 | `/track` | Track | misc | guest | — |
| 181 | `/tv` | Tv | tv | guest | — |
| 182 | `/videos/watch` | Watch | videos | guest | — |
| 183 | `/videos` | Videos | videos | buyer | — |
| 184 | `/wallet-card` | Wallet Card | account | guest | duplicate_suspect |
| 185 | `/wallet-cashout` | Wallet Cashout | account | guest | duplicate_suspect |
| 186 | `/wallet-history` | Wallet History | account | guest | duplicate_suspect |
| 187 | `/wallet-transfer` | Wallet Transfer | account | guest | duplicate_suspect |
| 188 | `/wallet` | Wallet | account | guest | duplicate_suspect |
| 189 | `/website` | Website | misc | guest | — |
| 190 | `/wholesale/admin/categories` | Categories | wholesale | admin | gated_role |
| 191 | `/wholesale/admin/chats` | Chats | wholesale | admin | gated_role |
| 192 | `/wholesale/admin/countries` | Countries | wholesale | admin | gated_role |
| 193 | `/wholesale/admin/flags` | Flags | wholesale | admin | gated_role |
| 194 | `/wholesale/admin` | Admin Home | wholesale | admin | gated_role |
| 195 | `/wholesale/admin/products` | Products | wholesale | admin | gated_role |
| 196 | `/wholesale/admin/reports` | Reports | wholesale | admin | gated_role |
| 197 | `/wholesale/admin/sellers` | Sellers | wholesale | admin | gated_role |
| 198 | `/wholesale/admin/warehouses` | Warehouses | wholesale | superadmin | gated_role |
| 199 | `/wholesale/blocked` | Blocked | wholesale | buyer | — |
| 200 | `/wholesale/categories/[slug]` | Categories Slug | wholesale | buyer | — |
| 201 | `/wholesale/categories` | Categories Home | wholesale | buyer | — |
| 202 | `/wholesale/city/[city]` | City City | wholesale | buyer | — |
| 203 | `/wholesale/compare` | Compare | wholesale | buyer | — |
| 204 | `/wholesale/country/[code]` | Country Code | wholesale | buyer | — |
| 205 | `/wholesale/deals` | Deals | wholesale | buyer | — |
| 206 | `/wholesale/disputes` | Disputes | wholesale | buyer | — |
| 207 | `/wholesale/favorites` | Favorites | wholesale | buyer | duplicate_suspect |
| 208 | `/wholesale/featured` | Featured | wholesale | buyer | — |
| 209 | `/wholesale/help` | Help | wholesale | guest | — |
| 210 | `/wholesale` | Wholesale Home | wholesale | guest | — |
| 211 | `/wholesale/inquiries/[id]` | Inquiries Id | wholesale | buyer | — |
| 212 | `/wholesale/inquiries` | Inquiries Home | wholesale | buyer | — |
| 213 | `/wholesale/map` | Map | wholesale | buyer | — |
| 214 | `/wholesale/notifications` | Notifications | wholesale | buyer | — |
| 215 | `/wholesale/pickup` | Pickup | wholesale | buyer | — |
| 216 | `/wholesale/products/[id]` | Products Id | wholesale | buyer | — |
| 217 | `/wholesale/quotes/[id]` | Quotes Id | wholesale | buyer | — |
| 218 | `/wholesale/recent` | Recent | wholesale | buyer | — |
| 219 | `/wholesale/search` | Search | wholesale | guest | — |
| 220 | `/wholesale/seller/analytics` | Analytics | wholesale | seller | gated_role |
| 221 | `/wholesale/seller/archived` | Archived | wholesale | seller | gated_role |
| 222 | `/wholesale/seller/availability` | Availability | wholesale | seller | gated_role |
| 223 | `/wholesale/seller/boost` | Boost | wholesale | seller | gated_role |
| 224 | `/wholesale/seller/customers` | Customers | wholesale | seller | gated_role |
| 225 | `/wholesale/seller/dashboard` | Dashboard | wholesale | seller | gated_role |
| 226 | `/wholesale/seller/documents` | Documents | wholesale | seller | gated_role |
| 227 | `/wholesale/seller/drafts` | Drafts | wholesale | seller | gated_role |
| 228 | `/wholesale/seller/earnings` | Earnings | wholesale | seller | gated_role |
| 229 | `/wholesale/seller/hours` | Hours | wholesale | seller | gated_role |
| 230 | `/wholesale/seller` | Seller Home | wholesale | seller | gated_role |
| 231 | `/wholesale/seller/inquiries` | Inquiries | wholesale | seller | gated_role |
| 232 | `/wholesale/seller/inventory` | Inventory | wholesale | seller | gated_role |
| 233 | `/wholesale/seller/media` | Media | wholesale | seller | gated_role |
| 234 | `/wholesale/seller/new` | New | wholesale | seller | gated_role |
| 235 | `/wholesale/seller/onboarding` | Onboarding | wholesale | seller | gated_role |
| 236 | `/wholesale/seller/plans` | Plans | wholesale | seller | gated_role |
| 237 | `/wholesale/seller/products/[id]/edit` | Edit | wholesale | seller | gated_role |
| 238 | `/wholesale/seller/profile` | Profile | wholesale | seller | gated_role |
| 239 | `/wholesale/seller/reviews` | Reviews | wholesale | seller | gated_role |
| 240 | `/wholesale/seller/settings` | Settings | wholesale | seller | gated_role |
| 241 | `/wholesale/seller/team` | Team | wholesale | seller | gated_role |
| 242 | `/wholesale/seller/tiers` | Tiers | wholesale | seller | gated_role |
| 243 | `/wholesale/seller/warehouse` | Warehouse | wholesale | seller | gated_role |
| 244 | `/wholesale/stores/[id]` | Stores Id | wholesale | buyer | — |
| 245 | `/wholesale/verification` | Verification | wholesale | buyer | — |
| 246 | `/wholesale/warehouses` | Warehouses | wholesale | buyer | — |

## Status

All screens use `layoutStatus: NOT_TESTED` and `functionalStatus: NOT_TESTED` for this baseline inventory. No route is marked PASS.

Machine-readable source: `docs/qa/native-244-screen-audit/SCREEN_INVENTORY.json`
