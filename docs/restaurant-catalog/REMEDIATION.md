# Restaurant PR #818 remediation

**Release held.** Reviewed against main `a3baf3418e70a50d7ef4696bbd478a06f8c121b4`. Code commits `d6f6e1ddfb0c3cc9e7d0d2fe0da036a0030972a9` and `460f8613d372ea5397ca10a4909d1e341e9bdf4e`. See [current checks](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/818/checks) and [all files](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/818/files). No production writes, provider configuration changes, merge, builds on EAS or publication.

## The 25 prior failures

All reproduced on the clean main worktree. They were independent of the restaurant changes. The counts below are the original failed cases, including one standalone CommonJS file.

| Cases | Suite | Cause and correction |
|---:|---|---|
| 3 | API video ingestion | Auth fixture omitted plan and staff context. Successful HEVC fixture was too short for a listing. Exercise eligible uploads plus explicit rejections for plan and duration. |
| 2 | API home mix and music recommendations | Default and paginated recommendation contracts disagreed. Default uses 7/2/1 and explicitly paginated discovery uses 5/2/3. Music remains gated. |
| 1 | API geo | External lookup could stall the local-index test. Model an outage and exercise a mixed-country provider response with exact assertions. |
| 1 | API Open Graph | The share action moved to PremiumListingDetail. Check route delegation, share action and actual URL. |
| 1 | API home promo | Broken poster had no reliable fallback. Scope failure to the poster and use the playable frame. |
| 1 | API beauty onboarding | Hardcoded country overrode an unresolved market. Require the selected country. |
| 6 | API and web promo contact | Outbound messages used preview URLs instead of watch links. Restore production watch links, including localhost normalization. |
| 2 | Web audio | Browser test harness mixed event realms. Use the target window's event class and run browser-dependent tests in jsdom. |
| 1 | Web boost | Smoke assertions expected inline copy after localization. Verify translated copy and recheck store availability before purchase. |
| 2 | Web hero | Music being disabled left only nine fallbacks. Add the real Restaurant route and asset. |
| 1 | Web alias | Equivalent inline profile redirect differed from the tested route contract. Use the captured user ID for the redirect. |
| 3 | Web desktop | Restore wholesale container, button and image sizing, retaining mobile touch dimensions. |
| 1 | CommonJS nginx | Resolve SPA prefix precedence and nest numeric crawler routes under the same prefixes. Static routing assertions passed. No live proxy was changed. |

## Verification on this branch

Use Node 24 and pnpm 10.26.1. Results overlap. Never run write-capable fixture suites against production.

- Frozen install and workspace typecheck passed. API and marketplace production builds passed. Vite reported large chunks and sourcemap warnings. Targeted ESLint on changed TypeScript using structural and hook dependency rules reported zero errors and 12 warnings.
- API Vitest ran with three workers against disposable PostgreSQL. Set DATABASE_URL and RESTAURANT_TEST_DB to separate local test databases with the application schema, RESTAURANT_DB_TEST and CATALOG_DB_TEST to 1 and BOOST_TEST_DATABASE to local. 2,233 tests passed in 306 files. The focused restaurant run passed 107 cases. Extra standalone suites passed 16 Node and 12 MonCash tests.
- `pnpm --filter @workspace/marketplace test:regression` passed 237 Node and 146 Vitest cases. Eight new cases exercise both clients with valid empty lists, missing or null arrays, 503 and 403. All nine artifact CommonJS files passed separately (44 reported tests).
- Mobile Node tests passed 792 cases. Preflight passed 56 files. Expo dependency alignment and local offline-capable iOS and Android JS exports passed. The AuthProvider simulation exercised login, offline restart, account switch, stale responses, logout and cart, checkout and push cleanup with mocked services.
- [18 browser captures](qa/) use the compiled web app, synthetic identity, repository fixture images, local HTTP restaurant handlers and PostgreSQL. [Profile](qa/profile.jpg), [menu](qa/menu.jpg), [detail](qa/detail.jpg), [carousel](qa/carousel.jpg), [gallery](qa/gallery.jpg), [owner](qa/owner.jpg), [add](qa/add.jpg), [edit](qa/edit.jpg), [tablet](qa/tablet-menu.jpg), [desktop](qa/desktop-profile.jpg), [desktop owner](qa/desktop-dishes.jpg). Chromium covered 320, 390, 430, 768, 820, 1024 and 1440 px across flows. These are web captures only.
- Delayed loads, 503, disconnect, retry and access revocation preserved six rows during transient failures, blocked stale ordering and cleared revoked access. Tested search, swipe, pinch, Escape, quantity changes, simulated interrupted upload, recovery, primary selection, photo removal and double save producing one PATCH. Owner tests rejected invalid selection, distinguished failed restaurant and order lists from empty results, and blocked editing until currency context returned. The native owner screens hide counts until authorized and ignore superseded responses. Cold offline menu recovery across process death is unverified.
- The original menu bug combined service-day filtering, closure and availability checks with false empty states. See the [catalog behavior and limitations](README.md). Production records and individual owner histories remain unverified. Checkout uses the existing restaurant cart and restaurant-managed delivery. No pricing, commission or driver policy change.

## Dependency and database safety

Full and production pnpm audits reported zero known advisories at the time of testing. No advisory exclusions were added. The full graph had 1,523 dependencies. The four [pnpm patches](../../patches/) adapt both Metro versions to byte input, query-string to the ESM decoder and rimraf to promise-based glob. URI decoding and callback deletion of a generated temporary fixture passed. The Docker build contexts copy these patches. No container deployment was performed.

The shared PostgreSQL pool previously disabled certificate verification for DigitalOcean. It now parses the URL once, authenticates remote TLS and accepts a trusted PEM through DATABASE_CA_CERT or the trusted root store. Three connection policy cases passed via `node --experimental-strip-types --test lib/db/tests/connection.test.ts`. **Before rollout, verify the provider CA and hostname with a read-only connection in the intended runtime.** A missing private CA can block startup. Do not disable verification. No schema migration or reset. Verify automatic backup, point-in-time recovery and the [read-only menu audit](menu-audit.sql) on authorized infrastructure.

## Integration and release holds

- Disposable combinations on the first remediation commit required manual reconciliation. For #816 at `378d145`, retain the newer patched dependency files and Restaurant banner, reconcile its explicit discovery profile and accessible wholesale and Beauty changes. 178 targeted tests passed. For #820 at `aac3b15`, reconcile the shared banner. 134 tests passed with disposable identity and restaurant integrations enabled. Neither draft was integrated into this PR. Repeat after either changes. These tests do not certify real Stripe Connect transfers.
- [Last provider read](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50654996022) showed both components on main with deploy_on_push true, deployment `337c6e4b-a1eb-4987-9eed-afe38c8dfb58` active and no pending deployment at that time. Repository routing records identify flexa-market as Express on /api with PostgreSQL, storage and payment dependencies. flexa-market2 serves the nginx SPA on / and forwards preview traffic to the API. No fresh provider spec was accessible. GitHub deploy and preview OTA workflows were disabled. [DigitalOcean's update contract](https://github.com/digitalocean/openapi/blob/main/specification/resources/apps/models/apps_update_app_request.yml) controls source versions, without guaranteeing deployment suppression. Require provider confirmation, both listeners paused and unchanged active and pending deployment state before a controlled merge.
- No authorized Stripe Test Mode, real Wasabi prefix, remote database, installed EAS fingerprint or native simulator/device evidence was available. Verify payment outcomes, signed events, duplicate capture and refunds, private storage access, upload recovery, real session and push isolation and role/country boundaries before release. No runtime match assumed.
- Expo Doctor 1.18.0 passed 16/17 locally after network retry. Directory metadata flagged unmaintained expo-av and missing records for flexa-background-upload, flexa-music-now-playing, expo-modules-core and expo-image-loader. The Apple target plugin warned about missing ios.appleTeamId. Do not suppress checks or change native modules outside the consolidated build review.
- PR gate passed. Release mode returned 2 with 37 automated passes, no automated failures and four reviews pending. Verify App Store privacy disclosures, Play Data Safety, policy review and first-run device QA. Validate actual native layouts, galleries, permissions, accessibility, languages, keyboard, offline behavior, ordering and tracking before sign-off. Do not merge or publish while holds remain.

## Rollback

No production rollback is needed. To undo these changes before release, revert the documentation and two remediation commits newest first on this branch and rerun CI. Do not deploy an older vulnerable dependency set. Before any future rollout record verified healthy API and web deployment IDs, database recovery point and matching native update groups. If a rollout fails, stop promotion, restore the compatible healthy component versions under the deployment hold, recheck health, menu visibility and existing order and payment state. Revert native updates only within an identical runtime. Preserve all PostgreSQL records and Wasabi objects.
