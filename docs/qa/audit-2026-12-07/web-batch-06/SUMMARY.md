# Web batch 06 (interactive under-tested modules)

2026-12-07T19:48:43.703Z

| Verdict | Count |
| --- | ---: |
| PASS | 41 |
| FAIL | 0 |
| BLOCKED | 0 |
| Total | 41 |

## Special rechecks

- **PASS** `unauth_admin_wall` — http=200; url=https://flexamarket.com/auth/login; loginWall=true; adminChrome=false
- **PASS** `wallet_consumer_exposure` — bottomPrimaryWallet=false; topBannerWallet=false; accountSideMenuWallet=true; walletRouteUi=True; url=https://flexamarket.com/wallet; wallet_not_in_primary_consumer_tabs; haiti_desktop_account_menu_ok

## Results

- **PASS** `unauth_admin_wall` — http=200; url=https://flexamarket.com/auth/login; loginWall=true; adminChrome=false
- **PASS** `login` — landed=https://flexamarket.com/
- **PASS** `jobs_interactive` — http=200; title=Djòb — Travay ann Ayiti — Flexa Market; url=https://flexamarket.com/jobs; cta=Categories; after=https://flexamarket.com/search
- **PASS** `music_sponsored_ads` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/music/sponsored-ads; cta=Skip to content; after=https://flexamarket.com/music/sponsored-ads#root
- **PASS** `music_home_nav` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/music; cta=Featured 1; after=https://flexamarket.com/music
- **PASS** `restaurant_restaurants` — http=200; title=Discover · Flexa Restaurant; url=https://flexamarket.com/restaurant/restaurants; cta=Orders; after=https://flexamarket.com/restaurant/my-orders
- **PASS** `restaurant_food_trucks` — http=200; title=Discover · Flexa Restaurant; url=https://flexamarket.com/restaurant/food-trucks
- **PASS** `restaurant_bakeries` — http=200; title=Discover · Flexa Restaurant; url=https://flexamarket.com/restaurant/bakeries
- **PASS** `restaurant_catering` — http=200; title=Discover · Flexa Restaurant; url=https://flexamarket.com/restaurant/catering
- **PASS** `restaurant_home_kitchens` — http=200; title=Discover · Flexa Restaurant; url=https://flexamarket.com/restaurant/home-kitchens
- **PASS** `restaurant_cart` — http=200; title=Cart · Flexa Restaurant; url=https://flexamarket.com/restaurant/cart
- **PASS** `restaurant_my_orders` — http=200; title=My orders · Flexa Restaurant; url=https://flexamarket.com/restaurant/my-orders
- **PASS** `services_favorites` — http=200; title=Favorites · Flexa Services; url=https://flexamarket.com/services/favorites
- **PASS** `services_my_bookings` — http=200; title=My bookings · Flexa Services; url=https://flexamarket.com/services/my-bookings
- **PASS** `services_my_quotes` — http=200; title=My quotes · Flexa Services; url=https://flexamarket.com/services/my-quotes
- **PASS** `services_safety` — http=200; title=Safety Center · Flexa Services; url=https://flexamarket.com/services/safety; cta=My Bookings; after=https://flexamarket.com/services/my-bookings
- **PASS** `services_digital` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/services/digital; cta=Skip to content; after=https://flexamarket.com/services/digital#root
- **PASS** `beauty_my_appointments` — http=200; title=My appointments · Séduire Beauty; url=https://flexamarket.com/beauty/my-appointments
- **PASS** `beauty_studio` — http=200; title=Beauty Studio · Séduire Beauty; url=https://flexamarket.com/beauty/studio; cta=My Appointments; after=https://flexamarket.com/beauty/my-appointments
- **PASS** `beauty_barbershop` — http=200; title=Barbershop · Séduire Beauty; url=https://flexamarket.com/beauty/barbershop
- **PASS** `beauty_onboarding` — http=200; title=Register · Séduire Beauty; url=https://flexamarket.com/beauty/onboarding
- **PASS** `autoparts_favorites` — http=200; title=Favorites · Autoparts; url=https://flexamarket.com/autoparts/favorites
- **PASS** `autoparts_orders` — http=200; title=Orders · Autoparts; url=https://flexamarket.com/autoparts/orders
- **PASS** `autoparts_request` — http=200; title=Request a part · Autoparts; url=https://flexamarket.com/autoparts/request
- **PASS** `autoparts_compatibility` — http=200; title=Compatibility · Autoparts; url=https://flexamarket.com/autoparts/compatibility
- **PASS** `wholesale_featured` — http=200; title=Featured wholesale · Flexa Wholesale; url=https://flexamarket.com/wholesale/featured; cta=Messages; after=https://flexamarket.com/messages
- **PASS** `wholesale_map` — http=200; title=Map · Flexa Wholesale; url=https://flexamarket.com/wholesale/map
- **PASS** `wholesale_favorites` — http=200; title=Favorites · Flexa Wholesale; url=https://flexamarket.com/wholesale/favorites
- **PASS** `wholesale_terms` — http=200; title=Wholesale Terms & Conditions · Flexa Wholesale; url=https://flexamarket.com/wholesale/terms
- **PASS** `wholesale_recent` — http=200; title=Recently viewed · Flexa Wholesale; url=https://flexamarket.com/wholesale/recent
- **PASS** `messages_hub` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/messages; cta=Messages; after=https://flexamarket.com/messages
- **PASS** `sell_publish_entry` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/sell; cta=Dashboard; after=https://flexamarket.com/sales
- **PASS** `settings_hub` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings; cta=Categories; after=https://flexamarket.com/search
- **PASS** `settings_security` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings/security
- **PASS** `settings_notifications` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings/notifications
- **PASS** `settings_help` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings/help
- **PASS** `settings_payments` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings/payments
- **PASS** `settings_addresses` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings/addresses
- **PASS** `settings_preferences` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings/preferences
- **PASS** `settings_country_region` — http=200; title=Flexa Market — Buy & sell online | flexamarket.com; url=https://flexamarket.com/settings/country-region
- **PASS** `wallet_consumer_exposure` — bottomPrimaryWallet=false; topBannerWallet=false; accountSideMenuWallet=true; walletRouteUi=True; url=https://flexamarket.com/wallet; wallet_not_in_primary_consumer_tabs; haiti_desktop_account_menu_ok

Read-only: no publish/pay mutations. Auth: superadmin UI login (except unauth /admin).
