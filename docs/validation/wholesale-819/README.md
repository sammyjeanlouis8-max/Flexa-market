# Wholesale PR 819 validation

**Release held for native validation.** The branch is codex/wholesale-redesign. No production database, storage, deployment or store submission was used for test writes.

## Evidence and limits

- [Catalog](home430.png) and [buyer product](detail430.png) show Chromium at 430 × 932 CSS pixels, rendered at 3×. The local production bundle read the public Haiti catalog and Wasabi image resources through a GET-only request handler. One real listing was returned.
- [Seller](seller.png), [owner](owner.png), [buyer](buyer.png), [Admin](admin.png) and [Super Admin](superadmin.png) show browser sessions backed by local PostgreSQL fixtures. The rice photograph was fetched from the public image endpoint and served locally for the fixture. The fixture price and stock differ deliberately from the public record. Admin screenshots look the same because both selected Haiti.
- Browser tests routed only the required endpoints. Five local accounts logged in through the real password endpoint. The test server mounted the production auth, Wholesale, quote and messaging routers. Production ingress, external delivery providers, paid transactions, push delivery and remote uploads were outside this isolated test. This verifies the routes and selected UI paths, not a deployment rehearsal.
- Mobile-sized screenshots are web evidence. On this Linux x86-64 host the Xcode tools, iOS Simulator, Android SDK, adb, emulator and /dev/kvm were unavailable. No authorized connected device runner was available. The existing iOS workflow uploads to TestFlight and the Android workflow builds on EAS. Neither validates a running app. Neither was triggered.
- Expo produced both Hermes bundles. Its configuration warned about ios.appleTeamId. Validate the signing team in the authorized build environment. No claim of binary signing, physical-device compatibility or store readiness.

## Database and HTTP checks

A disposable cluster used port 55819 on loopback. Vitest and authenticated workflow fixtures had separate scratch databases inside that cluster. Drizzle applied the shared schema. The workflow fixture also used the repository's KYC, fraud log and seller settings migrations. Test data remained local. GitHub CI now uses a job-local PostgreSQL 17 service, a dynamic port, the shared schema and the full set of Wholesale test files.

The original endpoint refused connections. After connectivity was restored the four Group D transaction tests ran. The other two suites needed the shared users table before creating settings with a foreign key. Creating the schema unblocked ten seller settings tests and four stock privacy and order tests. All original 18 ran. The new tests exercise custom quantity boundaries, legacy self-payments and chat revisions. See [test output](checks.txt).

1. Seller created a warehouse. Seller and buyer approval attempts returned 403. Admin approved the depot and Super Admin edited it.
2. Seller published inventory in the verified warehouse. A non-owner edit returned 403. Admin and seller edits succeeded. The product row and the inventory row both held 96. The test harness advanced the review sweep clock for the isolated listing.
3. A Canadian buyer could not reach the Haitian listing by supplying Haiti. The list excluded the product and detail returned 404. Both admin roles with Canadian profiles selected Haiti and saw the matching listing directly.
4. Invalid amounts, fractional counts, incorrect increments, above-stock requests and self-messaging were rejected. A 14-bag request at USD 23 arrived in the supplier's messages with a USD 322 estimate. A third party could not read that thread. Only the intended buyer accepted the supplier quote. No funds moved.
5. A second request originally retained the previous quantity. With the fix, 16, 16 and 14 produced one revised card, no duplicate and a final revision. The seller inbox was checked after each request.

## Browser and accessibility

The catalog and product checks covered 320 × 620, 430 × 932, 768 × 1024, 932 × 430 and 1440 × 1000. Checks included horizontal overflow, bottom navigation boundaries, gallery dismissal and the price change from USD 300 to 325 when increasing a real order from 12 to 13. The original image measured 1254 × 1254. The guest chat action opened login.

The first axe scan found low contrast and disabled zoom. This PR removes the restrictive viewport flags for the shared web document, improves contrast, and removes duplicate seller actions. A repeat scan using WCAG 2 A/AA and 2.1 A/AA tags returned zero violations on the six sampled signed-in screens. A delayed catalog request displayed eight placeholders. Simulated 503 and network failure states offered a retry. Seller and catalog retries recovered. This does not establish full offline support, accessibility conformance or every screen size and translation.

The one-line DigitalServiceSell change makes the existing undefined effect return explicit. The isolated effect was compared on main and the branch for absent, malformed and populated local drafts, invalid edit IDs and abort cleanup. All five matched. No live digital service was edited.

## Final checks on the application revision

The application revision is 55019b88959dad9a50e4844a87d71bb424870cf2. The following evidence commit contains only documentation, screenshots and logs.

- [Wholesale API check](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50636607976) passed all 216 tests in 29 suites without skips. PR validation, Mobile release preflight and Flexa Release Gate also passed. The local run of 212 tests preceded the four additional language tests. The focused local run covered all four alongside the catalog and marketplace schema tests.
- The 90 mobile client tests, 17 web Vitest tests, additional Node checks and the Wholesale regression script passed. Web Vitest used a temporary resolver and Node Web Storage. ESLint 9 passed on changed TypeScript files with temporary rules covering unused variables, unreachable code, debugger statements, duplicate cases and constant conditions. This is a limited lint check.
- The API and web type checks passed with the TypeScript native preview compiler. The preview compiler rejected the mobile project's baseUrl option, so mobile used the repository's TypeScript compiler successfully. API and web production builds passed. Vite reported shared UI source map and large chunk warnings. Both Expo bundles and the web build contained the Restaurant Supplies form and localized option text.
- Browser captures span this validation run. The public pages and role views preceded the final editor localization changes. The seller listing and editor captures use the final build. Checks across all 13 schema definitions found the two clients originally lacked Restaurant Supplies. Both now include it. [English](editor-en.png), [Haitian Creole](editor-ht.png), [French](editor-fr.png) and [Spanish](editor-es.png) show the localized editor. The saved title remained French. Packaging fields and dynamic labels were checked. A comprehensive linguistic review of all subcategories and secondary screens remains outstanding.
- On the final production bundle, the buyer clicked the chat action. The browser opened the correct conversation and the authenticated seller retrieved a card for 16 bags with an estimated total of USD 368. This covers the seller message API, not realtime device notifications.
- An unsaved edit survived simulated reconnect and focus. After saving and reloading, both product and depot inventory read 92. The seller [hid](hidden.png) and restored the item, canceled the first deletion prompt, then confirmed it. [Archival](archived.png) persisted across reload. The [failure screen](seller-error.png) recovered on retry.
- A read-only check of the existing production health endpoint returned HTTP 200 with status ok. This was a baseline only.

## Release and rollback

1. Keep the PR in draft until native validation is documented and all required checks pass on the intended revision. On authorized iOS and Android runtimes validate login, country switching, warehouse moderation, seller edits, chat, navigation and rotation. Check VoiceOver, TalkBack, large text, keyboard, safe areas, network recovery and unsaved edits. Capture genuine native screenshots. Include iPhone 15 Pro Max, compact phones and tablets. Check the runtime fingerprint before any OTA decision.
2. Record the current healthy main SHA, DigitalOcean app deployment ID, active native runtime and update IDs. Recheck the merged diff and ensure the shared schema is compatible. Use the existing main branch deployment workflow once approved. Avoid a second deployment while the automatic rollout runs.
3. Verify the DigitalOcean deployment reaches ACTIVE with the intended SHA, GET /api/healthz returns 200, and the catalog, country restrictions, authorized role views and read-only chat access behave as expected. Compare error rates and latency against the previous healthy release. Do not use production data for destructive tests.
4. If health or role isolation regresses, stop further rollout. Restore the recorded healthy deployment through the same DigitalOcean app, then revert the PR merge on main through normal review and CI to reconcile source. Preserve database rows and Wasabi objects. If a separate native update was actually released, restore the prior compatible update for that runtime. Recheck health, access controls and error rates before resuming. No rollback was executed.
