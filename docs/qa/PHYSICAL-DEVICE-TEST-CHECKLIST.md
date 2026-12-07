# PHYSICAL-DEVICE-TEST-CHECKLIST.md

**Purpose:** Manual QA on physical devices after automated/technical validation.
**Generated:** 2026-12-07 (America/New_York)
**Devices:** iPhone 16 Pro Max · Samsung Galaxy S21
**Native screens inventoried from repo:** 261 active routes (excluding layouts / not-found / legacy).
**Flexa TV:** Intentionally **disabled** for initial launch — only PD-TV-001 confirms inaccessibility. Do **not** test TV catalog/playback as a launch feature.

## How to use (non-developer)
1. Use a dedicated test account for the **Required role** column (never a real customer).
2. Follow **Steps** exactly. Fill **Actual result**, mark **PASS / FAIL / BLOCKED / NOT TESTED**, attach a screenshot.
3. Do **not** mark PASS from a loading spinner alone — confirm the data is saved and still there after restart when the steps say so.
4. Stop before any **real money** charge. Payments require Stripe **test mode** keys from the owner.
5. If a role account is missing, mark **BLOCKED** and note “missing credentials”.

## Result legend
| Status | Meaning |
|--------|---------|
| PASS | Observed expected business result end-to-end |
| FAIL | Wrong/broken behavior with evidence |
| BLOCKED | Cannot run (credentials, flag, device permission, undeployed fix) |
| NOT TESTED | Not yet executed |

## Severity
- **P0** — launch blocker
- **P1** — must fix before wide release
- **P2** — polish

## iPhone 16 Pro Max

| Test ID | Module | Role | Screen / path | Steps | Expected | Actual | Status | Screenshot | Severity | APIs |
|---|---|---|---|---|---|---|---|---|---|---|
| IOS-ACC-001 | Account | Buyer | Login (`auth/login → Sign in`) | Open app → Tap Sign In → Enter test buyer email/password → Tap Login | Home/tab bar loads; user avatar/name visible |  | NOT TESTED |  | P0 | `POST /auth/login, GET /users/me` |
| IOS-ACC-002 | Account | Buyer | Register (`auth/register`) | Open Register → Fill name, email, phone, password, country → Submit → Confirm email/SMS if prompted | Account created; redirected to home or verification |  | NOT TESTED |  | P0 | `POST /auth/register` |
| IOS-ACC-003 | Account | Buyer | KYC / Identity (`kyc + settings/security`) | Open KYC → Allow camera/gallery → Upload ID front/back → Submit | Upload progress completes; status Pending/Under review; survives restart |  | NOT TESTED |  | P0 | `POST identity/upload endpoints` |
| IOS-ACC-004 | Account | Buyer | Profile photo (`edit-profile`) | Open Edit Profile → Tap avatar → Choose Camera or Gallery → Crop if shown → Save | New photo appears in profile and drawer after restart |  | NOT TESTED |  | P0 | `PUT /users/me, storage upload` |
| IOS-ACC-005 | Account | Buyer | Account deletion (`delete-account`) | Open Delete Account → Read warning → Confirm deletion flow | Account scheduled/deleted per policy; cannot login after completion |  | NOT TESTED |  | P0 | `DELETE /users/me` |
| IOS-MKT-001 | Core Market | Seller | Sell publish (`(tabs)/sell → publish`) | Tap Sell → Add product photos (camera+gallery) → Optional product video → Fill title/price/category/condition → Save draft → Publish | Listing visible in My Listings and search; media renders; draft recoverable |  | NOT TESTED |  | P0 | `POST /listings, storage` |
| IOS-MKT-002 | Core Market | Seller | Edit / delete listing (`sell-edit/[id] + my-listings`) | Open My Listings → Edit title/price/photos → Save → Delete listing → Confirm | Changes persist; deleted listing no longer public |  | NOT TESTED |  | P0 | `PATCH/DELETE /listings/:id` |
| IOS-MKT-003 | Core Market | Buyer | Search / filters (`(tabs)/search`) | Search a keyword → Apply category/price/location filters → Open a result | Results match filters; PDP opens with images |  | NOT TESTED |  | P0 | `GET /listings` |
| IOS-MKT-004 | Core Market | Buyer | Cart / checkout (`cart → checkout`) | Add item to cart → Open cart → Proceed to checkout → Stop before live charge | Totals correct; Stripe/checkout UI loads in test mode only |  | NOT TESTED |  | P0 | `GET/POST cart/checkout` |
| IOS-MKT-005 | Core Market | Buyer | Orders (`orders`) | Open Orders → Open an order detail → Check status timeline | Order status matches server; media/receipts render |  | NOT TESTED |  | P1 | `GET /orders` |
| IOS-MSG-001 | Messaging | Buyer | Text chat (`(tabs)/inbox → chat/[id]`) | Open a conversation → Send text → Confirm delivery ticks/status | Message appears for both sides after refresh |  | NOT TESTED |  | P0 | `POST /messages` |
| IOS-MSG-002 | Messaging | Buyer | Photo message (`chat/[id]`) | Tap attachment → Allow gallery/camera → Send photo | Progress shown; image bubble renders; persists after restart |  | NOT TESTED |  | P0 | `POST /messages media` |
| IOS-MSG-003 | Messaging | Buyer | Video message (`chat/[id]`) | Attach short video → Send → Play in thread | Video uploads and plays in-app |  | NOT TESTED |  | P0 | `POST /messages media` |
| IOS-MSG-004 | Messaging | Buyer | Voice message (`chat/[id]`) | Hold/mic record → Send voice → Play linear progress | Voice plays; duration correct; survives restart |  | NOT TESTED |  | P0 | `POST /messages voice` |
| IOS-RST-001 | Restaurant | Seller | Create restaurant (`restaurant/add → owner`) | Open Restaurant → Start create/onboarding → Upload business docs + photos → Publish menu dish | Restaurant appears in discover for allowed country; menu visible |  | NOT TESTED |  | P0 | `POST /restaurants, menu APIs` |
| IOS-RST-002 | Restaurant | Buyer | Order food (`restaurant/[id] → cart → checkout`) | Browse restaurant → Add dish → Checkout | Order created; owner sees order |  | NOT TESTED |  | P0 | `restaurant order APIs` |
| IOS-RST-003 | Restaurant | Super Admin | Country policy (`restaurant/admin/countries`) | Open countries admin → Edit notes for a suspended country → Save → Reopen | Notes persist (DB) |  | NOT TESTED |  | P1 | `PUT /admin/restaurants/countries/:code` |
| IOS-WS-001 | Wholesale | Seller | Publish wholesale product (`wholesale/seller/new`) | Complete seller onboarding docs if needed → Add product photos → Set MOQ/tiers → Publish | Product visible in wholesale search |  | NOT TESTED |  | P0 | `wholesale product APIs` |
| IOS-WS-002 | Wholesale | Buyer | Quote / inquiry (`wholesale/products/[id]`) | Request quote → Attach message → Submit | Inquiry appears in seller inbox |  | NOT TESTED |  | P1 | `wholesale inquiry APIs` |
| IOS-BTY-001 | Séduire Beauty | Provider | Publish beauty service (`beauty/onboarding → center-services`) | Onboard studio → Upload portfolio photos → Publish service → Set calendar | Service bookable in discover |  | NOT TESTED |  | P0 | `beauty APIs` |
| IOS-BTY-002 | Séduire Beauty | Buyer | Book appointment (`beauty/book`) | Pick service → Choose slot → Confirm | Appointment in my-appointments |  | NOT TESTED |  | P0 | `beauty booking APIs` |
| IOS-SVC-001 | Services | Provider | Publish professional service (`services/onboarding → center-services`) | Complete onboarding → Upload portfolio → Publish service | Service visible in discover/categories |  | NOT TESTED |  | P0 | `services APIs` |
| IOS-SVC-002 | Services | Buyer | Request quote (`services/quote`) | Open provider → Request quote → Attach photo if needed | Quote appears in my-quotes |  | NOT TESTED |  | P1 | `services quote APIs` |
| IOS-AP-001 | Auto Parts | Seller | Publish part (`autoparts/add-product`) | Register store if needed → Add part photos → Enter OEM/compat → Publish | Part searchable; photos render |  | NOT TESTED |  | P0 | `autoparts APIs` |
| IOS-AP-002 | Auto Parts | Buyer | Smart scan (`smart-scan`) | Allow camera → Scan barcode/part → Review results | Results or clear empty state; no crash |  | NOT TESTED |  | P1 | `autoparts scan APIs` |
| IOS-MUS-001 | Music | Artist | Upload track (`music/upload`) | Pick audio file → Add cover art → Fill metadata → Upload → Publish | Track playable in Music home; cover shows |  | NOT TESTED |  | P0 | `POST music upload` |
| IOS-MUS-002 | Music | Buyer | Playback + background (`(tabs)/music → now-playing`) | Play a track → Lock screen / switch apps → Use next/prev if available → Return to app | Audio continues/resumes correctly; controls respond |  | NOT TESTED |  | P0 | `music stream APIs` |
| IOS-MUS-003 | Music | Buyer | Like track (`music now-playing`) | Tap like → Refresh → Confirm liked state | Like persists |  | NOT TESTED |  | P1 | `POST /music/:id/like` |
| IOS-BST-001 | Boost / Videos | Seller | Boost video upload (`boost-video / booster`) | Start boost → Upload promotional video → Set targeting → Submit for review | Upload progress; status pending moderation |  | NOT TESTED |  | P0 | `boost media APIs` |
| IOS-BST-002 | Boost / Videos | Moderator | Approve boost video (`admin media reviews`) | Open pending boost media → Preview → Approve → Confirm live | Video appears in feed/boost surfaces |  | NOT TESTED |  | P0 | `admin media review APIs` |
| IOS-BST-003 | Boost / Videos | Buyer | Watch promo video (`videos / videos/watch`) | Open Videos → Play a boost/promo video | Plays in-app; unrelated to Flexa TV |  | NOT TESTED |  | P1 | `videos feed APIs` |
| IOS-DRV-001 | Delivery | Driver | Driver apply + docs (`driver-apply`) | Apply as driver → Upload ID/selfie/docs → Submit | Application status visible |  | NOT TESTED |  | P0 | `driver application APIs` |
| IOS-DRV-002 | Delivery | Driver | Accept delivery (`driver-dashboard / delivery/deliveries`) | Go online → Accept available job → Navigate tracking | Job assigned; buyer tracking updates |  | NOT TESTED |  | P0 | `delivery APIs` |
| IOS-ADM-001 | Administration | Admin | Admin hub (`admin/index → modules`) | Open Flexa Control → Open Users, Orders, Payments, Reports | Modules load; unauthorized roles blocked |  | NOT TESTED |  | P0 | `GET /admin/me` |
| IOS-ADM-002 | Administration | Moderator | Moderation (`admin-moderation / reports`) | Open reports queue → Take action on one report | Action recorded; content updated |  | NOT TESTED |  | P1 | `reports APIs` |
| IOS-TV-001 | Flexa TV (disabled) | Any | TV inaccessible (`Drawer / deep link /tv`) | Confirm Flexa TV not in drawer → Open deep link /tv if possible → Confirm unavailable screen → Confirm Music and Videos still work | TV hidden/unavailable; Music & Boost still work; no catalog playback |  | NOT TESTED |  | P0 | `GET /tv/* → 403 FLEXA_TV_DISABLED` |
| IOS-IOS-001 | Platform | Buyer | iOS safe area / keyboard (`chat + sell forms`) | Open chat composer → Focus keyboard → Scroll long form on sell | No overlap with home indicator; inputs visible |  | NOT TESTED |  | P0 | `n/a` |
| IOS-AND-001 | Platform | Buyer | Android status bar / back (`any screen`) | Open nested screen → Use system back → Check status bar contrast | Back navigates correctly; content not under status bar |  | NOT TESTED |  | P0 | `n/a` |
| IOS-NET-001 | Platform | Buyer | Network interrupt (`any upload`) | Start photo upload → Enable airplane mode mid-upload → Restore network → Retry | Error shown; retry succeeds; no corrupt listing |  | NOT TESTED |  | P0 | `upload APIs` |
| IOS-RSTART-001 | Platform | Buyer | App restart persistence (`after publish/message`) | Publish listing or send media → Force-quit app → Relaunch | Content still visible |  | NOT TESTED |  | P0 | `GET resources` |
| IOS-NOTIF-001 | Platform | Buyer | Push notifications (`notifications`) | Trigger a notification (message/order) → Tap notification | Opens correct screen |  | NOT TESTED |  | P1 | `push + GET /notifications` |
| IOS-AUTHZ-001 | Security | Buyer | Unauthorized admin (`admin routes`) | While logged in as buyer, open /admin | Access denied / redirected |  | NOT TESTED |  | P0 | `GET /admin/me 403` |
| IOS-AUTHZ-002 | Security | Seller | Ownership protection (`sell-edit other listing`) | Attempt to edit another user listing via deep link | Forbidden / not found |  | NOT TESTED |  | P0 | `PATCH /listings/:id` |

## Samsung Galaxy S21

| Test ID | Module | Role | Screen / path | Steps | Expected | Actual | Status | Screenshot | Severity | APIs |
|---|---|---|---|---|---|---|---|---|---|---|
| AND-ACC-001 | Account | Buyer | Login (`auth/login → Sign in`) | Open app → Tap Sign In → Enter test buyer email/password → Tap Login | Home/tab bar loads; user avatar/name visible |  | NOT TESTED |  | P0 | `POST /auth/login, GET /users/me` |
| AND-ACC-002 | Account | Buyer | Register (`auth/register`) | Open Register → Fill name, email, phone, password, country → Submit → Confirm email/SMS if prompted | Account created; redirected to home or verification |  | NOT TESTED |  | P0 | `POST /auth/register` |
| AND-ACC-003 | Account | Buyer | KYC / Identity (`kyc + settings/security`) | Open KYC → Allow camera/gallery → Upload ID front/back → Submit | Upload progress completes; status Pending/Under review; survives restart |  | NOT TESTED |  | P0 | `POST identity/upload endpoints` |
| AND-ACC-004 | Account | Buyer | Profile photo (`edit-profile`) | Open Edit Profile → Tap avatar → Choose Camera or Gallery → Crop if shown → Save | New photo appears in profile and drawer after restart |  | NOT TESTED |  | P0 | `PUT /users/me, storage upload` |
| AND-ACC-005 | Account | Buyer | Account deletion (`delete-account`) | Open Delete Account → Read warning → Confirm deletion flow | Account scheduled/deleted per policy; cannot login after completion |  | NOT TESTED |  | P0 | `DELETE /users/me` |
| AND-MKT-001 | Core Market | Seller | Sell publish (`(tabs)/sell → publish`) | Tap Sell → Add product photos (camera+gallery) → Optional product video → Fill title/price/category/condition → Save draft → Publish | Listing visible in My Listings and search; media renders; draft recoverable |  | NOT TESTED |  | P0 | `POST /listings, storage` |
| AND-MKT-002 | Core Market | Seller | Edit / delete listing (`sell-edit/[id] + my-listings`) | Open My Listings → Edit title/price/photos → Save → Delete listing → Confirm | Changes persist; deleted listing no longer public |  | NOT TESTED |  | P0 | `PATCH/DELETE /listings/:id` |
| AND-MKT-003 | Core Market | Buyer | Search / filters (`(tabs)/search`) | Search a keyword → Apply category/price/location filters → Open a result | Results match filters; PDP opens with images |  | NOT TESTED |  | P0 | `GET /listings` |
| AND-MKT-004 | Core Market | Buyer | Cart / checkout (`cart → checkout`) | Add item to cart → Open cart → Proceed to checkout → Stop before live charge | Totals correct; Stripe/checkout UI loads in test mode only |  | NOT TESTED |  | P0 | `GET/POST cart/checkout` |
| AND-MKT-005 | Core Market | Buyer | Orders (`orders`) | Open Orders → Open an order detail → Check status timeline | Order status matches server; media/receipts render |  | NOT TESTED |  | P1 | `GET /orders` |
| AND-MSG-001 | Messaging | Buyer | Text chat (`(tabs)/inbox → chat/[id]`) | Open a conversation → Send text → Confirm delivery ticks/status | Message appears for both sides after refresh |  | NOT TESTED |  | P0 | `POST /messages` |
| AND-MSG-002 | Messaging | Buyer | Photo message (`chat/[id]`) | Tap attachment → Allow gallery/camera → Send photo | Progress shown; image bubble renders; persists after restart |  | NOT TESTED |  | P0 | `POST /messages media` |
| AND-MSG-003 | Messaging | Buyer | Video message (`chat/[id]`) | Attach short video → Send → Play in thread | Video uploads and plays in-app |  | NOT TESTED |  | P0 | `POST /messages media` |
| AND-MSG-004 | Messaging | Buyer | Voice message (`chat/[id]`) | Hold/mic record → Send voice → Play linear progress | Voice plays; duration correct; survives restart |  | NOT TESTED |  | P0 | `POST /messages voice` |
| AND-RST-001 | Restaurant | Seller | Create restaurant (`restaurant/add → owner`) | Open Restaurant → Start create/onboarding → Upload business docs + photos → Publish menu dish | Restaurant appears in discover for allowed country; menu visible |  | NOT TESTED |  | P0 | `POST /restaurants, menu APIs` |
| AND-RST-002 | Restaurant | Buyer | Order food (`restaurant/[id] → cart → checkout`) | Browse restaurant → Add dish → Checkout | Order created; owner sees order |  | NOT TESTED |  | P0 | `restaurant order APIs` |
| AND-RST-003 | Restaurant | Super Admin | Country policy (`restaurant/admin/countries`) | Open countries admin → Edit notes for a suspended country → Save → Reopen | Notes persist (DB) |  | NOT TESTED |  | P1 | `PUT /admin/restaurants/countries/:code` |
| AND-WS-001 | Wholesale | Seller | Publish wholesale product (`wholesale/seller/new`) | Complete seller onboarding docs if needed → Add product photos → Set MOQ/tiers → Publish | Product visible in wholesale search |  | NOT TESTED |  | P0 | `wholesale product APIs` |
| AND-WS-002 | Wholesale | Buyer | Quote / inquiry (`wholesale/products/[id]`) | Request quote → Attach message → Submit | Inquiry appears in seller inbox |  | NOT TESTED |  | P1 | `wholesale inquiry APIs` |
| AND-BTY-001 | Séduire Beauty | Provider | Publish beauty service (`beauty/onboarding → center-services`) | Onboard studio → Upload portfolio photos → Publish service → Set calendar | Service bookable in discover |  | NOT TESTED |  | P0 | `beauty APIs` |
| AND-BTY-002 | Séduire Beauty | Buyer | Book appointment (`beauty/book`) | Pick service → Choose slot → Confirm | Appointment in my-appointments |  | NOT TESTED |  | P0 | `beauty booking APIs` |
| AND-SVC-001 | Services | Provider | Publish professional service (`services/onboarding → center-services`) | Complete onboarding → Upload portfolio → Publish service | Service visible in discover/categories |  | NOT TESTED |  | P0 | `services APIs` |
| AND-SVC-002 | Services | Buyer | Request quote (`services/quote`) | Open provider → Request quote → Attach photo if needed | Quote appears in my-quotes |  | NOT TESTED |  | P1 | `services quote APIs` |
| AND-AP-001 | Auto Parts | Seller | Publish part (`autoparts/add-product`) | Register store if needed → Add part photos → Enter OEM/compat → Publish | Part searchable; photos render |  | NOT TESTED |  | P0 | `autoparts APIs` |
| AND-AP-002 | Auto Parts | Buyer | Smart scan (`smart-scan`) | Allow camera → Scan barcode/part → Review results | Results or clear empty state; no crash |  | NOT TESTED |  | P1 | `autoparts scan APIs` |
| AND-MUS-001 | Music | Artist | Upload track (`music/upload`) | Pick audio file → Add cover art → Fill metadata → Upload → Publish | Track playable in Music home; cover shows |  | NOT TESTED |  | P0 | `POST music upload` |
| AND-MUS-002 | Music | Buyer | Playback + background (`(tabs)/music → now-playing`) | Play a track → Lock screen / switch apps → Use next/prev if available → Return to app | Audio continues/resumes correctly; controls respond |  | NOT TESTED |  | P0 | `music stream APIs` |
| AND-MUS-003 | Music | Buyer | Like track (`music now-playing`) | Tap like → Refresh → Confirm liked state | Like persists |  | NOT TESTED |  | P1 | `POST /music/:id/like` |
| AND-BST-001 | Boost / Videos | Seller | Boost video upload (`boost-video / booster`) | Start boost → Upload promotional video → Set targeting → Submit for review | Upload progress; status pending moderation |  | NOT TESTED |  | P0 | `boost media APIs` |
| AND-BST-002 | Boost / Videos | Moderator | Approve boost video (`admin media reviews`) | Open pending boost media → Preview → Approve → Confirm live | Video appears in feed/boost surfaces |  | NOT TESTED |  | P0 | `admin media review APIs` |
| AND-BST-003 | Boost / Videos | Buyer | Watch promo video (`videos / videos/watch`) | Open Videos → Play a boost/promo video | Plays in-app; unrelated to Flexa TV |  | NOT TESTED |  | P1 | `videos feed APIs` |
| AND-DRV-001 | Delivery | Driver | Driver apply + docs (`driver-apply`) | Apply as driver → Upload ID/selfie/docs → Submit | Application status visible |  | NOT TESTED |  | P0 | `driver application APIs` |
| AND-DRV-002 | Delivery | Driver | Accept delivery (`driver-dashboard / delivery/deliveries`) | Go online → Accept available job → Navigate tracking | Job assigned; buyer tracking updates |  | NOT TESTED |  | P0 | `delivery APIs` |
| AND-ADM-001 | Administration | Admin | Admin hub (`admin/index → modules`) | Open Flexa Control → Open Users, Orders, Payments, Reports | Modules load; unauthorized roles blocked |  | NOT TESTED |  | P0 | `GET /admin/me` |
| AND-ADM-002 | Administration | Moderator | Moderation (`admin-moderation / reports`) | Open reports queue → Take action on one report | Action recorded; content updated |  | NOT TESTED |  | P1 | `reports APIs` |
| AND-TV-001 | Flexa TV (disabled) | Any | TV inaccessible (`Drawer / deep link /tv`) | Confirm Flexa TV not in drawer → Open deep link /tv if possible → Confirm unavailable screen → Confirm Music and Videos still work | TV hidden/unavailable; Music & Boost still work; no catalog playback |  | NOT TESTED |  | P0 | `GET /tv/* → 403 FLEXA_TV_DISABLED` |
| AND-IOS-001 | Platform | Buyer | iOS safe area / keyboard (`chat + sell forms`) | Open chat composer → Focus keyboard → Scroll long form on sell | No overlap with home indicator; inputs visible |  | NOT TESTED |  | P0 | `n/a` |
| AND-AND-001 | Platform | Buyer | Android status bar / back (`any screen`) | Open nested screen → Use system back → Check status bar contrast | Back navigates correctly; content not under status bar |  | NOT TESTED |  | P0 | `n/a` |
| AND-NET-001 | Platform | Buyer | Network interrupt (`any upload`) | Start photo upload → Enable airplane mode mid-upload → Restore network → Retry | Error shown; retry succeeds; no corrupt listing |  | NOT TESTED |  | P0 | `upload APIs` |
| AND-RSTART-001 | Platform | Buyer | App restart persistence (`after publish/message`) | Publish listing or send media → Force-quit app → Relaunch | Content still visible |  | NOT TESTED |  | P0 | `GET resources` |
| AND-NOTIF-001 | Platform | Buyer | Push notifications (`notifications`) | Trigger a notification (message/order) → Tap notification | Opens correct screen |  | NOT TESTED |  | P1 | `push + GET /notifications` |
| AND-AUTHZ-001 | Security | Buyer | Unauthorized admin (`admin routes`) | While logged in as buyer, open /admin | Access denied / redirected |  | NOT TESTED |  | P0 | `GET /admin/me 403` |
| AND-AUTHZ-002 | Security | Seller | Ownership protection (`sell-edit other listing`) | Attempt to edit another user listing via deep link | Forbidden / not found |  | NOT TESTED |  | P0 | `PATCH /listings/:id` |

## Full native screen inventory (reference)
Use this list to ensure no active module screen is skipped during exploratory passes. TV is listed only for disable confirmation.

| # | Module | Screen route |
|---|---|---|
| INV-001 | Core Market | `(tabs)/cart` |
| INV-002 | Core Market | `(tabs)/inbox` |
| INV-003 | Core Market | `(tabs)/index` |
| INV-004 | Core Market | `(tabs)/music` |
| INV-005 | Core Market | `(tabs)/profile` |
| INV-006 | Core Market | `(tabs)/search` |
| INV-007 | Core Market | `(tabs)/sell` |
| INV-008 | Account | `addresses` |
| INV-009 | Administration | `admin/[module]` |
| INV-010 | Administration | `admin/analytics` |
| INV-011 | Administration | `admin/index` |
| INV-012 | Administration | `admin/more` |
| INV-013 | Administration | `admin/orders` |
| INV-014 | Administration | `admin/payments` |
| INV-015 | Administration | `admin/support/[id]` |
| INV-016 | Administration | `admin-moderation` |
| INV-017 | Administration | `admin-reports` |
| INV-018 | Platform | `agents` |
| INV-019 | Platform | `analytics` |
| INV-020 | Account | `auth/forgot-password` |
| INV-021 | Account | `auth/login-phone` |
| INV-022 | Account | `auth/login` |
| INV-023 | Account | `auth/register` |
| INV-024 | Auto Parts | `autoparts/[id]` |
| INV-025 | Auto Parts | `autoparts/add-product` |
| INV-026 | Auto Parts | `autoparts/categories` |
| INV-027 | Auto Parts | `autoparts/center-revenue` |
| INV-028 | Auto Parts | `autoparts/center-reviews` |
| INV-029 | Auto Parts | `autoparts/center` |
| INV-030 | Auto Parts | `autoparts/favorites` |
| INV-031 | Auto Parts | `autoparts/garage` |
| INV-032 | Auto Parts | `autoparts/index` |
| INV-033 | Auto Parts | `autoparts/inventory` |
| INV-034 | Auto Parts | `autoparts/map` |
| INV-035 | Auto Parts | `autoparts/offers` |
| INV-036 | Auto Parts | `autoparts/order/[id]` |
| INV-037 | Auto Parts | `autoparts/orders` |
| INV-038 | Auto Parts | `autoparts/product/[id]` |
| INV-039 | Auto Parts | `autoparts/register` |
| INV-040 | Auto Parts | `autoparts/request` |
| INV-041 | Auto Parts | `autoparts/status` |
| INV-042 | Auto Parts | `autoparts/stores` |
| INV-043 | Auto Parts | `autoparts/verification` |
| INV-044 | Séduire Beauty | `beauty/[id]` |
| INV-045 | Séduire Beauty | `beauty/barbershop` |
| INV-046 | Séduire Beauty | `beauty/book` |
| INV-047 | Séduire Beauty | `beauty/c/[slug]` |
| INV-048 | Séduire Beauty | `beauty/categories` |
| INV-049 | Séduire Beauty | `beauty/center-calendar` |
| INV-050 | Séduire Beauty | `beauty/center-portfolio` |
| INV-051 | Séduire Beauty | `beauty/center-revenue` |
| INV-052 | Séduire Beauty | `beauty/center-reviews` |
| INV-053 | Séduire Beauty | `beauty/center-services` |
| INV-054 | Séduire Beauty | `beauty/center-settings` |
| INV-055 | Séduire Beauty | `beauty/center-staff` |
| INV-056 | Séduire Beauty | `beauty/center` |
| INV-057 | Séduire Beauty | `beauty/discover` |
| INV-058 | Séduire Beauty | `beauty/favorites` |
| INV-059 | Séduire Beauty | `beauty/index` |
| INV-060 | Séduire Beauty | `beauty/map` |
| INV-061 | Séduire Beauty | `beauty/my-appointments` |
| INV-062 | Séduire Beauty | `beauty/onboarding` |
| INV-063 | Séduire Beauty | `beauty/studio` |
| INV-064 | Platform | `bnpl` |
| INV-065 | Boost / Videos | `boost-analytics` |
| INV-066 | Boost / Videos | `boost-video` |
| INV-067 | Boost / Videos | `boost` |
| INV-068 | Boost / Videos | `booster` |
| INV-069 | CalcAI | `calculator` |
| INV-070 | Core Market | `cart` |
| INV-071 | Messaging | `chat/[id]` |
| INV-072 | Platform | `chatbot` |
| INV-073 | Core Market | `checkout-success` |
| INV-074 | Core Market | `checkout` |
| INV-075 | Platform | `commission-promo` |
| INV-076 | Platform | `credit-score` |
| INV-077 | Account | `delete-account` |
| INV-078 | Delivery | `delivery/apply` |
| INV-079 | Delivery | `delivery/deliveries` |
| INV-080 | Delivery | `delivery/job/[id]` |
| INV-081 | Delivery | `delivery-tracking` |
| INV-082 | Delivery | `driver/dashboard` |
| INV-083 | Delivery | `driver-apply` |
| INV-084 | Delivery | `driver-dashboard` |
| INV-085 | Delivery | `driver-job` |
| INV-086 | Account | `edit-profile` |
| INV-087 | Platform | `esim` |
| INV-088 | Core Market | `favorites` |
| INV-089 | Platform | `flex-card-repay` |
| INV-090 | Platform | `help-center` |
| INV-091 | Jobs | `jobs` |
| INV-092 | Account | `kyc` |
| INV-093 | Account | `language-picker` |
| INV-094 | Platform | `leaderboard` |
| INV-095 | Platform | `legal/[slug]` |
| INV-096 | Core Market | `listing/[id]` |
| INV-097 | Core Market | `listings/[id]` |
| INV-098 | Platform | `loans` |
| INV-099 | Account | `login` |
| INV-100 | Delivery | `manager` |
| INV-101 | Core Market | `map` |
| INV-102 | Music | `music/earnings` |
| INV-103 | Music | `music/library` |
| INV-104 | Music | `music/now-playing` |
| INV-105 | Music | `music/play/[id]` |
| INV-106 | Music | `music/playlist/[id]` |
| INV-107 | Music | `music/playlists` |
| INV-108 | Music | `music/profile` |
| INV-109 | Music | `music/search` |
| INV-110 | Music | `music/sponsored-ads` |
| INV-111 | Music | `music/upload` |
| INV-112 | Music | `music` |
| INV-113 | Boost / Videos | `my-boosts` |
| INV-114 | Core Market | `my-drafts` |
| INV-115 | Core Market | `my-listings` |
| INV-116 | Boost / Videos | `my-videos` |
| INV-117 | Core Market | `notifications` |
| INV-118 | Core Market | `offers` |
| INV-119 | Core Market | `orders/[id]` |
| INV-120 | Core Market | `orders` |
| INV-121 | Core Market | `profile/[id]` |
| INV-122 | Referral | `referral/history` |
| INV-123 | Referral | `referral` |
| INV-124 | Restaurant | `restaurant/[id]` |
| INV-125 | Restaurant | `restaurant/add` |
| INV-126 | Restaurant | `restaurant/admin/countries` |
| INV-127 | Restaurant | `restaurant/cart` |
| INV-128 | Restaurant | `restaurant/category/[type]` |
| INV-129 | Restaurant | `restaurant/checkout` |
| INV-130 | Restaurant | `restaurant/discover` |
| INV-131 | Restaurant | `restaurant/favorites` |
| INV-132 | Restaurant | `restaurant/food-trucks` |
| INV-133 | Restaurant | `restaurant/home-kitchens` |
| INV-134 | Restaurant | `restaurant/index` |
| INV-135 | Restaurant | `restaurant/map` |
| INV-136 | Restaurant | `restaurant/my-orders` |
| INV-137 | Restaurant | `restaurant/my-reservations` |
| INV-138 | Restaurant | `restaurant/owner/dishes` |
| INV-139 | Restaurant | `restaurant/owner/food-safety` |
| INV-140 | Restaurant | `restaurant/owner/identity` |
| INV-141 | Restaurant | `restaurant/owner/menu` |
| INV-142 | Restaurant | `restaurant/owner/orders` |
| INV-143 | Restaurant | `restaurant/owner/reservations` |
| INV-144 | Restaurant | `restaurant/owner/settings` |
| INV-145 | Restaurant | `restaurant/owner` |
| INV-146 | Restaurant | `restaurant/restaurants` |
| INV-147 | Platform | `sales` |
| INV-148 | Core Market | `saved` |
| INV-149 | Core Market | `sell-edit/[id]` |
| INV-150 | Core Market | `sell` |
| INV-151 | Services | `services/[id]` |
| INV-152 | Services | `services/barbershop` |
| INV-153 | Services | `services/book` |
| INV-154 | Services | `services/c/[slug]` |
| INV-155 | Services | `services/categories` |
| INV-156 | Services | `services/center-calendar` |
| INV-157 | Services | `services/center-portfolio` |
| INV-158 | Services | `services/center-quotes` |
| INV-159 | Services | `services/center-revenue` |
| INV-160 | Services | `services/center-reviews` |
| INV-161 | Services | `services/center-services` |
| INV-162 | Services | `services/center-settings` |
| INV-163 | Services | `services/center-staff` |
| INV-164 | Services | `services/center` |
| INV-165 | Services | `services/digital/[id]` |
| INV-166 | Services | `services/digital/index` |
| INV-167 | Services | `services/digital/sell` |
| INV-168 | Services | `services/discover` |
| INV-169 | Services | `services/favorites` |
| INV-170 | Services | `services/incident` |
| INV-171 | Services | `services/index` |
| INV-172 | Services | `services/map` |
| INV-173 | Services | `services/my-bookings` |
| INV-174 | Services | `services/my-quotes` |
| INV-175 | Services | `services/onboarding` |
| INV-176 | Services | `services/pins` |
| INV-177 | Services | `services/quote` |
| INV-178 | Services | `services/safety` |
| INV-179 | Services | `services/studio` |
| INV-180 | Services | `services/verification` |
| INV-181 | Account | `settings/help` |
| INV-182 | Account | `settings/identity` |
| INV-183 | Account | `settings/notifications` |
| INV-184 | Account | `settings/payments` |
| INV-185 | Account | `settings/privacy` |
| INV-186 | Account | `settings/security` |
| INV-187 | Account | `settings/videos` |
| INV-188 | Account | `settings` |
| INV-189 | Core Market | `shop/[id]` |
| INV-190 | Platform | `smart-scan` |
| INV-191 | Payments | `stripe-checkout` |
| INV-192 | Account | `subscription` |
| INV-193 | Messaging | `support/[id]` |
| INV-194 | Messaging | `support` |
| INV-195 | Delivery | `track/[trackingNumber]` |
| INV-196 | Delivery | `track` |
| INV-197 | Flexa TV (disabled) | `tv` |
| INV-198 | Boost / Videos | `videos/watch` |
| INV-199 | Boost / Videos | `videos` |
| INV-200 | Platform | `website` |
| INV-201 | Wholesale | `wholesale/admin/categories` |
| INV-202 | Wholesale | `wholesale/admin/chats` |
| INV-203 | Wholesale | `wholesale/admin/countries` |
| INV-204 | Wholesale | `wholesale/admin/flags` |
| INV-205 | Wholesale | `wholesale/admin/index` |
| INV-206 | Wholesale | `wholesale/admin/products` |
| INV-207 | Wholesale | `wholesale/admin/reports` |
| INV-208 | Wholesale | `wholesale/admin/sellers` |
| INV-209 | Wholesale | `wholesale/admin/warehouses` |
| INV-210 | Wholesale | `wholesale/blocked` |
| INV-211 | Wholesale | `wholesale/categories/[slug]` |
| INV-212 | Wholesale | `wholesale/categories/index` |
| INV-213 | Wholesale | `wholesale/city/[city]` |
| INV-214 | Wholesale | `wholesale/compare` |
| INV-215 | Wholesale | `wholesale/country/[code]` |
| INV-216 | Wholesale | `wholesale/deals` |
| INV-217 | Wholesale | `wholesale/disputes` |
| INV-218 | Wholesale | `wholesale/favorites` |
| INV-219 | Wholesale | `wholesale/featured` |
| INV-220 | Wholesale | `wholesale/help` |
| INV-221 | Wholesale | `wholesale/index` |
| INV-222 | Wholesale | `wholesale/inquiries/[id]` |
| INV-223 | Wholesale | `wholesale/inquiries/index` |
| INV-224 | Wholesale | `wholesale/map` |
| INV-225 | Wholesale | `wholesale/notifications` |
| INV-226 | Wholesale | `wholesale/orders/[id]` |
| INV-227 | Wholesale | `wholesale/orders/index` |
| INV-228 | Wholesale | `wholesale/payments/[id]` |
| INV-229 | Wholesale | `wholesale/pickup` |
| INV-230 | Wholesale | `wholesale/products/[id]` |
| INV-231 | Wholesale | `wholesale/quotes/[id]` |
| INV-232 | Wholesale | `wholesale/recent` |
| INV-233 | Wholesale | `wholesale/search` |
| INV-234 | Wholesale | `wholesale/seller/analytics` |
| INV-235 | Wholesale | `wholesale/seller/archived` |
| INV-236 | Wholesale | `wholesale/seller/availability` |
| INV-237 | Wholesale | `wholesale/seller/boost` |
| INV-238 | Wholesale | `wholesale/seller/customers` |
| INV-239 | Wholesale | `wholesale/seller/dashboard` |
| INV-240 | Wholesale | `wholesale/seller/documents` |
| INV-241 | Wholesale | `wholesale/seller/drafts` |
| INV-242 | Wholesale | `wholesale/seller/earnings` |
| INV-243 | Wholesale | `wholesale/seller/hours` |
| INV-244 | Wholesale | `wholesale/seller/index` |
| INV-245 | Wholesale | `wholesale/seller/inquiries` |
| INV-246 | Wholesale | `wholesale/seller/inventory` |
| INV-247 | Wholesale | `wholesale/seller/media` |
| INV-248 | Wholesale | `wholesale/seller/new` |
| INV-249 | Wholesale | `wholesale/seller/onboarding` |
| INV-250 | Wholesale | `wholesale/seller/plans` |
| INV-251 | Wholesale | `wholesale/seller/products/[id]/edit` |
| INV-252 | Wholesale | `wholesale/seller/profile` |
| INV-253 | Wholesale | `wholesale/seller/reviews` |
| INV-254 | Wholesale | `wholesale/seller/settings` |
| INV-255 | Wholesale | `wholesale/seller/team` |
| INV-256 | Wholesale | `wholesale/seller/tiers` |
| INV-257 | Wholesale | `wholesale/seller/warehouse` |
| INV-258 | Wholesale | `wholesale/stores/[id]` |
| INV-259 | Wholesale | `wholesale/terms` |
| INV-260 | Wholesale | `wholesale/verification` |
| INV-261 | Wholesale | `wholesale/warehouses` |

## Upload checklist (apply on every media workflow)
For each upload test above, also verify:
- File selection works
- Camera / gallery permission prompts appear and can be granted
- Wrong file type / oversized file is rejected with a clear message
- Upload progress is visible
- File lands in Wasabi/storage (URL loads)
- Database shows the media attached to the right entity
- Media renders correctly after publish
- Retry works after a failed attempt
- Only the owner/authorized role can modify
- Still visible after force-quit + relaunch

## Out of scope
- Flexa TV catalog, live broadcast, admin TV import (except PD-TV-001 / IOS-TV-001 / AND-TV-001)
- Live Stripe charges
- New App Store / Play submissions
