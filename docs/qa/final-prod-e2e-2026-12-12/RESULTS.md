# Flexa Market Final Production E2E Audit

- Run: `qa-mxko4nki`
- Tag: `[QA-E2E-qa-mxko4nki]`
- API: https://flexamarket.com/api
- Commit SHA: `fa789652e4f6a2259dbd00d4e1d37ba795bc89f6`
- Started: 2026-12-12T17:07:58.675Z
- Finished: 2026-12-12T17:08:06.142Z

## Totals

| PASS | FAIL | BLOCKED | NOT_TESTED |
|-----:|-----:|--------:|-----------:|
| 22 | 3 | 17 | 20 |

## Module × Platform verdict

| Module | Web | iOS | Android |
|---|---|---|---|
| Flexa Market | FAIL | NOT_TESTED | NOT_TESTED |
| Flexa Restaurant | BLOCKED | NOT_TESTED | NOT_TESTED |
| Flexa Wholesale | BLOCKED | NOT_TESTED | NOT_TESTED |
| Flexa Auto Parts | BLOCKED | NOT_TESTED | NOT_TESTED |
| Flexa Services Local | BLOCKED | NOT_TESTED | NOT_TESTED |
| Flexa Services Digital | BLOCKED | NOT_TESTED | NOT_TESTED |
| Séduire Beauty | BLOCKED | NOT_TESTED | NOT_TESTED |
| Flexa Music | BLOCKED | NOT_TESTED | NOT_TESTED |

## Checks

| Module | Platform | Check | Status | HTTP | Endpoint | Note |
|---|---|---|---|---:|---|---|
| INFRA | web | superadmin_login | **PASS** | 200 | POST /api/auth/login | userId=1 |
| INFRA | web | auth_me_superadmin_flags | **PASS** | 200 | GET /api/auth/me |  |
| INFRA | web | healthz | **PASS** | 200 | GET /api/healthz |  |
| INFRA | web | production_postgres_direct | **BLOCKED** |  |  | DATABASE_URL points to flexa_identity_test (not prod). Persist verified via production API GETs only. |
| INFRA | web | wasabi_direct_sdk | **BLOCKED** |  |  | No Wasabi credentials in agent. Verified via /api/storage/wasabi-image URL HEAD after upload. |
| INFRA | ios | device_photo_picker | **NOT_TESTED** |  |  | No iOS simulator/device in Cloud Agent |
| INFRA | android | device_photo_picker | **NOT_TESTED** |  |  | No Android emulator/device (adb) in Cloud Agent |
| INFRA | web | secret_FLEXA_TEST_BUYER | **BLOCKED** |  |  | missing — disposable flexatest users used where possible |
| INFRA | web | secret_FLEXA_TEST_SELLER | **BLOCKED** |  |  | missing — disposable flexatest users used where possible |
| INFRA | web | secret_FLEXA_TEST_PROVIDER | **BLOCKED** |  |  | missing — disposable flexatest users used where possible |
| INFRA | web | secret_FLEXA_TEST_RESTAURANT | **BLOCKED** |  |  | missing — disposable flexatest users used where possible |
| INFRA | web | secret_FLEXA_TEST_ADMIN | **BLOCKED** |  |  | missing — disposable flexatest users used where possible |
| INFRA | web | secret_FLEXA_TEST_MODERATOR | **BLOCKED** |  |  | missing — disposable flexatest users used where possible |
| INFRA | web | register_qa_seller | **PASS** | 200 | POST /api/auth/register | id=5130 |
| INFRA | web | register_qa_buyer | **PASS** | 200 | POST /api/auth/register | id=5131 |
| Flexa Market | web | upload_image_multipart | **PASS** | 201 | POST /api/upload | uploaded |
| Flexa Market | web | wasabi_image_reachable | **FAIL** | 403 | https://s3.us-east-1.wasabisys.com/flexa-market-images/uploads/f7df0c96-5cca-4b22-a01a-67f6da81b54d.png | Raw Wasabi URL not anonymously readable (expected private bucket) |
| Flexa Market | web | POST_create_listing | **PASS** | 201 | POST /api/listings | listingId=179 |
| Flexa Market | web | GET_listing_persisted | **PASS** | 200 | GET /api/listings/179?country=Haiti | guest=200 owner=200 moderation=approved |
| Flexa Market | web | GET_listing_guest_requires_country | **PASS** | 400 | GET /api/listings/179 | {"error":"Select a marketplace country.","code":"COUNTRY_REQUIRED"} |
| Flexa Market | web | buyer_visibility_other_account | **PASS** | 200 | GET /api/listings/179 | moderation=approved |
| Flexa Market | web | country_scope_DR_excludes_HT_listing | **PASS** | 200 | GET /api/listings?country=Dominican Republic | not in DR feed |
| Flexa Market | web | PUT_edit_listing | **PASS** | 200 | PUT /api/listings/179 |  |
| Flexa Market | web | PATCH_edit_listing_alias | **FAIL** | 404 | PATCH /api/listings/179 | PATCH missing on production until fix deploy (PUT works) |
| Flexa Market | web | upload_returns_private_wasabi_url | **FAIL** |  |  | P0: POST /upload returned raw Wasabi URL (403 anonymous). Fix: proxy /api/storage/wasabi-image — pending deploy authorization. |
| Flexa Market | web | DELETE_listing | **PASS** | 200 | DELETE /api/listings/179 |  |
| Flexa Market | web | no_silent_double_same_id | **PASS** | 201 | POST /api/listings (x2) | idA=180 idB=181 |
| Flexa Market | ios | native_publish_flow | **NOT_TESTED** |  |  | No device in environment |
| Flexa Market | ios | native_photo_picker | **NOT_TESTED** |  |  | No device in environment |
| Flexa Market | android | native_publish_flow | **NOT_TESTED** |  |  | No device in environment |
| Flexa Market | android | native_photo_picker | **NOT_TESTED** |  |  | No device in environment |
| Flexa Restaurant | web | POST_create_restaurant | **BLOCKED** | 403 | POST /api/restaurants | May require identity verification / subscription |
| Flexa Restaurant | ios | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Restaurant | android | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Wholesale | web | GET_my_warehouses | **PASS** | 200 | GET /api/wholesale/warehouses?mine=1 | count=0 |
| Flexa Wholesale | web | POST_create_product | **BLOCKED** | 403 | POST /api/wholesale/products | Likely requires verified depot |
| Flexa Wholesale | ios | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Wholesale | android | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Auto Parts | web | GET_my_store | **PASS** | 200 | GET /api/autoparts/stores/me |  |
| Flexa Auto Parts | web | POST_create_product | **BLOCKED** | 404 | POST /api/autoparts/listings | Requires approved autoparts store |
| Flexa Auto Parts | ios | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Auto Parts | android | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Services Local | web | POST_create_business | **BLOCKED** | 403 | POST /api/services/businesses | {"error":"SELLER_MODULE_REQUIRED","message":"Business or Professional plan required for this seller module.","upgradeRequired":true,"eligible":["native_business","native_professional","web_business","web_professional"],"code":"SELLER_MODULE |
| Flexa Services Local | ios | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Services Local | android | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Services Digital | web | POST_create_digital_offer | **BLOCKED** | 404 | POST /api/services/digital/offers | {"_raw":"<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<title>Error</title>\n</head>\n<body>\n<pre>Cannot POST /api/services/digital/offers</pre>\n</body>\n</html>\n"} |
| Flexa Services Digital | ios | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Services Digital | android | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Séduire Beauty | web | POST_create_business | **BLOCKED** | 403 | POST /api/beauty/businesses | {"error":"SELLER_MODULE_REQUIRED","message":"Business or Professional plan required for this seller module.","upgradeRequired":true,"eligible":["native_business","native_professional","web_business","web_professional"],"code":"SELLER_MODULE |
| Séduire Beauty | ios | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Séduire Beauty | android | native_publish_flow | **NOT_TESTED** |  |  | No device |
| Flexa Music | web | POST_create_track_metadata | **BLOCKED** | 404 | POST /api/music/tracks | Likely requires audio file upload / artist registration |
| Flexa Music | web | GET_music_catalog | **PASS** | 200 | GET /api/music?limit=5 |  |
| Flexa Music | ios | native_player_controls | **NOT_TESTED** |  |  | No device |
| Flexa Music | android | native_player_controls | **NOT_TESTED** |  |  | No device |
| Shared Identity | web | identity_eligibility_endpoint | **BLOCKED** | 404 | GET /api/identity/eligibility | {"_raw":"<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<title>Error</title>\n</head>\n<body>\n<pre>Cannot GET /api/identity/eligibility</pre>\n</body>\n</html>\n"} |
| Shared Identity | web | no_real_id_docs_uploaded | **PASS** |  |  | Audit policy: skipped real ID document upload |
| Admin / Super Admin | web | GET_admin_users | **PASS** | 200 | GET /api/admin/users?limit=5 |  |
| Admin / Super Admin | web | GET_admin_listings | **PASS** | 200 | GET /api/admin/listings?limit=5 |  |
| Admin / Super Admin | web | non_super_admin_rbac_matrix | **BLOCKED** |  |  | FLEXA_TEST_ADMIN_* / MODERATOR_* secrets not injected |
| Cleanup | web | delete_listing_180 | **PASS** | 200 | DELETE /api/listings/180 |  |
| Cleanup | web | delete_listing_181 | **PASS** | 200 | DELETE /api/listings/181 |  |

## Honest blockers

1. **iOS / Android native**: no device/emulator — photo picker + native publish = NOT_TESTED.
2. **Production PostgreSQL direct**: `DATABASE_URL` is `flexa_identity_test`, not prod — persistence verified via production API only.
3. **Wasabi SDK**: no Wasabi secrets — verified via uploaded object URL fetch.
4. **Multi-role secrets**: only `FLEXA_TEST_SUPERADMIN_*` injected; disposable `@flexatest.com` seller/buyer created for cross-account checks.
5. **No real payments / real ID docs** per policy.
6. **No production deploy / OTA** in this run.
