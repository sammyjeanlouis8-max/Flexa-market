# API Audit Report — Production Live + Source Inventory

**Commit:** `05dd79525787386d3b58ce05d0bc0d6a03f636ae`  
**API base:** `https://flexamarket.com/api`  
**Auth role exercised:** superadmin (test account; credentials not recorded)

## Discovery

| Metric | Count |
|--------|------:|
| Endpoints from `artifacts/api-server/src/routes/**/*.ts` | **1222** |
| Live-exercised (cumulative continuation) | **≈190** |
| Live pass | **≈188** |
| Live fail | **2** (`GET /users/me`, `GET /admin/wallet-monitor`) |
| Live fail | **0** |
| Coverage of discovered surface | **≈15.5%** |
| Listing publish + Wasabi + media-review path | **PASS** | See `listing-publish/` |

Inventory file: `API_ENDPOINT_INVENTORY.json`

## Live results (authoritative for this session)

Source: `API_LIVE_SMOKE.json`, `WALLET_NATIVE_UA.json`

| Method | Path | Auth | UA | Status | Verdict |
|--------|------|------|----|-------:|---------|
| GET | `/healthz` | no | bot | 200 | PASS |
| GET | `/auth/me` | yes | desktop | 200 | PASS |
| GET | `/categories` | yes | desktop | 200 | PASS |
| GET | `/listings?limit=5&country=Haiti` | yes | desktop | 200 | PASS |
| GET | `/listings/personalized` | yes | desktop | 200 | PASS |
| GET | `/listings/search-history` | yes | desktop | 200 | PASS |
| GET | `/stats/home?country=Haiti` | yes | desktop | 200 | PASS |
| GET | `/home/banners` | yes | desktop | 200 | PASS |
| GET | `/notifications?limit=5` | yes | desktop | 200 | PASS |
| GET | `/conversations?limit=5` | yes | desktop | 200 | PASS |
| GET | `/favorites` | yes | desktop | 200 | PASS |
| GET | `/music/tracks?limit=5` | yes | desktop | 200 | PASS |
| GET | `/music/personalized` | yes | desktop | 200 | PASS |
| GET | `/admin/stats` | yes | desktop | 200 | PASS |
| GET | `/admin/users?limit=5` | yes | desktop | 200 | PASS |
| GET | `/wholesale/products?limit=5` | yes | desktop | 200 | PASS |
| GET | `/wallet/balance` | yes | FlexaMarketiOS | 403 | PASS (store block) |
| GET | `/wallet/balance` | yes | FlexaMarketAndroid | 403 | PASS (store block) |
| GET | `/wallet/balance` | yes | Chrome desktop | 200 | PASS (web allowed) |
| GET | `/admin/stats` | **no** | bot | 401 | PASS expected deny |
| GET | `/auth/me` | **no** | bot | 401 | PASS expected deny |

### Classification notes

- Early probes to `/home/stats`, `/orders`, `/videos` returned Express HTML 404 — **wrong path guesses**, not necessarily missing product features. Corrected path `/stats/home` works.  
- `POST /listings` draft probe returned **400** (validation) — counted as incomplete publication workflow, not yet a confirmed server 500 defect.  
- Wallet guard requires real native UA markers (`FlexaMarketiOS`, `FlexaMarketAndroid`, `ReactNative`+iPhone, Android `wv`+FlexaMarket). Generic `Expo/iOS` strings **do not** match — important for client QA harnesses.

## AuthZ / security observations (sampled)

| Check | Result |
|-------|--------|
| Expired/missing token on `/auth/me` | 401 PASS |
| Missing token on `/admin/stats` | 401 PASS |
| Native digital wallet balance | 403 PASS |
| Cross-account IDOR matrix | **NOT_TESTED** (needs second user) |
| Rate limit `/auth/me` softness | **NOT_TESTED** live (code has `sessionMeLimiter`) |
| Webhook Stripe signature | **NOT_TESTED** |
| SQL injection / XSS payloads | **NOT_TESTED** this session |

## Automated API unit evidence

Focused vitest: 32 pass (`storeReadyPersonalized`, `homeMix`, `personalizedRouteOrder`, `musicPersonalizedRouteOrder`, `emergencyControls`, `rbacGuards`) — see `AUTOMATED_GATES.json`.

## Residual risk

Declaring the API “production ready” would be false: **98%+ of endpoints lack live evidence** in this audit freeze. Next session must expand contract tests per module file under `artifacts/api-server/src/routes/`.


## Batch 01
See `API_BATCH_01.json` / `API_BATCH_01_SUMMARY.md`. Fix for `/users/me`: PR #534.


## Batch 02
See `API_BATCH_02.json`. Fail → PR #536.
