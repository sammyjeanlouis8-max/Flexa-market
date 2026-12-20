# PR #818 validation and release decision

[Current remediation results](REMEDIATION.md) supersede this historical snapshot.

**Hold release.** Code revision `5793b2185a4118c19aa04334cd405f6dac93bc00` extends `98f12488f29d0334f5a78f0fa3df627b99cf78ac`. Base main was `4c5cc666cee17bf204bd5039240a412f0baf82c8`. See [catalog findings and original test scope](README.md) and [current CI](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/818/checks). No production reads, mutations, deployments, store submissions or OTA publication occurred.

## Corrections

- Web and native editors save incomplete fields and uploaded photo references locally, keyed by authenticated owner, restaurant and dish. Recovery waits for an authorized fetch, checks the server revision and rejects drafts older than seven days. Local picker files and unfinished upload bytes are excluded. Retry interrupted uploads by selecting those images again. A synchronous lock guards rapid saves.
- Native auth fences late successful and expired-session responses and serializes push cleanup across account switches. Logout and switches clear restaurant cart state and mobile pending checkout. Local storage failure can still prevent persistence.
- Payment creation verifies customer, restaurant, amount and currency. An uncertain existing intent, closed order or released inventory cannot start another payment. Retries use a stable Stripe key. Conditional updates protect payment state and duplicate success notifications. Full refunds use a stable key, preserve pending status until confirmation and compare cumulative refunds in the charged currency. Reconcile unresolved outcomes against Stripe before any further financial operation.
- No schema migration, new storage provider, driver integration, native dependency, commission change or Music activation.

## Executed checks

| Scope | Evidence |
| --- | --- |
| TypeScript and builds | API, marketplace and mobile project checks exited 0. API and production web builds exited 0. Vite warned about source maps and chunk sizes. |
| ESLint | 35 changed TS/TSX files with standalone ESLint 9, TypeScript parser and seven core correctness rules. Zero errors and one unused suppression warning. No project lint configuration was available. |
| Restaurant API | 104 passed across 28 files including local PostgreSQL and HTTP tests, scoped draft recovery and simulated Stripe. The disposable database included the existing status history migration. |
| Other regression tests | 271 passed across 16 API files covering PR smoke cases, push, storage proxy and payment state. Web passed four Vitest and four Node contact tests with TS path resolution. Counts across runs may overlap. |
| Native | Mobile release preflight passed 55 files. Expo exported production JS/assets for both platforms. Expo warned about missing ios.appleTeamId. No device or signed binary build. |
| Session simulation | React test renderer mounted the mobile AuthProvider using mocked storage, networking, push and RevenueCat. Login, offline restart, account switch, stale 401, late success after logout, cart/checkout clearing and active 401 passed. No real push delivery or server token refresh tested. |
| Web | Local Chromium on the production bundle, synthetic app-shell identity, actual restaurant routes with local PostgreSQL, fixture media and external requests blocked. Profile, search, menu, single/multiple images, touch swipe and pinch, keyboard gallery, cart quantity 2 to 3, dashboard and forms exercised at applicable 390/820/1440 px widths. Home, profile, owner dashboard and editor also checked for horizontal overflow at 320/430/768/1024 px. |
| Resilience | Delayed menu, HTTP 503, disconnected request and retry preserved six loaded rows. Cold load and failed reload avoided false empty states. Simulated upload interruption, retry, primary selection, removal, reload of new/edit drafts and two rapid clicks yielding one PATCH passed. No durable offline menu after process death was demonstrated. |
| Release gate | PR mode passed. Release mode exited 2 with 37 passes, zero automated failures and four outstanding reviews. Apple privacy labels, Play Data Safety, current platform policies and first-run visual device QA require evidence. |

[18 actual browser captures](qa/) include [mobile web](qa/profile.jpg), [gallery](qa/gallery.jpg), [draft](qa/draft.jpg), [owner](qa/owner.jpg), [tablet](qa/tablet-menu.jpg) and [desktop](qa/desktop-profile.jpg). These use repository fixture images. No native screenshots were taken.

## Finance dependency

[PR #816](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/816) revision `eeb54e6c0710afbd887e3c13e262b5ec90e3ca4a` merged in a disposable tree without conflicts. Only `artifacts/marketplace/src/pages/services/digital/DigitalServiceSell.tsx` overlaps and the two versions are identical. 135 tests across 18 files passed on the combined tree including commission webhooks, payouts, RBAC, listing checkout, Stripe lifecycle and restaurant payment safety. Recheck if either PR changes.

Restaurant uses a platform PaymentIntent with flexaModule=restaurant, restaurantOrderId, restaurantId, customerId and usesFlexaDrivers=false. The checkout webhook dispatches payment and refund events to restaurant handlers. Existing HTG conversion uses the configured USD charge rate. Restaurant launch commission remains zero. The [Connect readiness review](https://github.com/sammyjeanlouis8-max/Flexa-market/blob/eeb54e6c0710afbd887e3c13e262b5ec90e3ca4a/docs/pr816/readiness.md) leaves recipient, settlement timing, cancellations and continued launch terms unresolved. No approval inferred from passing tests.

## Unverified release requirements

1. Only repository configuration was accessible. The shared PostgreSQL pool reads DATABASE_URL and the DigitalOcean branch disables server certificate verification. Confirm the managed CA and use a verified TLS read-only session for [the aggregate audit](menu-audit.sql). It ran on local fixtures inside a read-only transaction ending in rollback. Compare against incident traces and a known-good baseline. Past service dates alone do not prove deletion or same-day expiration. Live dish counts, relationships, timezone windows, publication, isolation and recovery remain unknown. Never point integration tests at production.
2. No authorized Wasabi binding. Real isolated-prefix upload, reorder, replacement, deletion, recovery under throttling, private object denial and cross-device loading remain open. No bucket objects were created or removed.
3. No Stripe sandbox credentials or test webhook binding. Verify successful, declined, duplicate and refunded transactions, signed callbacks, currencies, quantities, delivery fees and settlement against approved terms. Local fake Stripe responses cannot verify money movement.
4. No device runners or EAS token. Verify full iOS/Android flows including checkout, tracking, pickup, merchant delivery, Super Admin, physical push isolation, session renewal and device layouts. Production compatibility gate exited 1. Local fingerprints were iOS `a74dc868cd94b9d3bbd4819699c08d819f710346` and Android `9bdb93b24f5dcf85c1cc8e962b42f89e9c575390`. Compare each to the installed production binary. A mismatch requires a native build. No OTA while unknown.
5. Resolve all manual gates and recheck CI on the exact release candidate. Production health and post-deployment smoke tests remain pending.

## Rollback

Before release record both DigitalOcean deployment IDs, matching EAS update groups and database backup status. If needed halt rollout, restore prior compatible API and web revisions together, revert the merge through review and restore only a known-good update for the same native runtime. Preserve all records and objects. Reconcile outstanding intents and refunds before resuming checkout. Verify ownership, country boundaries, daily expiry, closed catalogs, cart totals and duplicate callbacks. No schema rollback is needed.
