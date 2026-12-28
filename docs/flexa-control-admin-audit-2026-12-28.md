# Flexa Control — admin audit, phase 1 (2026-12-28)

## Scope and observations

Read-only review of the live Super Admin console: Command Center, Admin Team, staff MFA, Operations, Appeals, Admin Actions, Global Search, System Health, Audit Export, Wholesale, Auto Parts, Services, Restaurants and Beauty. The observed staff directory had 11 members (3 Super Admin, 8 Admin), all geographically global, including QA/test accounts. The role editor exposed Support, Moderator, Admin and Super Admin. MFA was optional; the reviewing account was not enrolled. No production account, role, scope, MFA setting or business data was changed.

## Changes in this PR

- Align advertised role capabilities with API guards (including the finance guard, ban vs temporary restriction, and all-staff audit).
- Add a read-only Access Center to web and native navigation: role, assigned geographic scope, capability list and current MFA status. Preserve native store-binary restrictions.
- Apply user and listing geographic restrictions before global-search limits. Deny malformed geographic assignments; reject stale elevated flags for geographic scope checks. Correct text searches incorrectly matching every nonempty phone number.
- Limit order, delivery and report searches to Super Admin pending reusable object-level filters for those categories. Existing authorized module pages remain the preferred path for other roles.
- Limit staff activity feed, audit list, detail, related timeline, statistics and flagging to the calling administrator's own records, except Super Admin. Align classic activity export with canonical role and protect CSV from formula injection.
- Avoid asynchronous search results resurfacing after the web query/session changes.
- Normalize country aliases for analytics presentation only; display country breakdown in the native dashboard as well.
- Localize Access Center in web EN/HT/FR/ES/PT and native EN/HT/FR/ES. Server remains the permission boundary.

## Benchmark sources

- eBay Team Access: https://www.ebay.com/help/account/team-access/team-access?id=5197 — delegate specific tasks with separate staff identities.
- eBay Seller Center: https://www.ebay.com/sellercenter/ebay-for-business/team-access — role/task-specific visibility and two-factor enrollment.
- Stripe dashboard search: https://docs.stripe.com/dashboard/search — restricted cross-account search and field filters.
- OWASP Authorization Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html — least privilege, deny by default, validate authorization on every request.

## Next phases, not implemented here

P0: Audit and unify object-level authorization across delivery list/cancel/force-complete and order overview. Current delivery list uses profile country rather than assigned staff scope; the order overview uses country but does not apply department/city scope. Delivery cancellation and force-completion also need explicit target-scope and financial-action checks. These financial workflows require integration tests with disposable PostgreSQL and must not be widened or silently changed without verification. Run authenticated cross-role integration tests, verify the new UI on physical devices or authenticated simulators against a non-production test deployment; confirm scope denial for each route (read, write, detail, export), not only search. Review real staff assignments with the owner: identify authorized test accounts; remove global scope from roles that do not need it; retain a documented recovery super admin. Do not disable accounts without verifying ownership and need.

P1: Design independent Finance, Delivery Operations and read-only Auditor capabilities without inheriting unrestricted Admin privileges. Map per-module read/edit/approve/export permissions and implement role-specific server checks; migrate existing assignments explicitly. Require MFA progressively, beginning with Super Admin and finance, after recovery codes and recovery process are tested. Introduce auditable invited/active/revoked staff lifecycle and periodic access review. Re-enable order/delivery/report global search for appropriately scoped roles only after sharing target-level authorization. Add role-aware links and deny-state design for all direct links.

P2: Test module parity on all three surfaces including queue filters, assignment, bulk actions, appeal resolution, exports, KYC evidence, order/fulfillment and money movement; distinguish read-only staff audit and payment approvals. Add action-reason and second approval for high-impact changes where appropriate; prescription of no automatic account sanctions from device-sharing alone remains unchanged.

This audit is a first hardening pass, not certification of the whole admin console. Do not merge or deploy merely on the basis of a static inspection; use CI, authenticated staging and owner review.

## Local verification results

- Workspace libraries, API, web and native TypeScript checks: passed.
- API build and web production bundle: passed (web emitted existing source-map/chunk-size warnings).
- Offline Expo production JS/Hermes export: passed for iOS and Android (not signed native binaries or device tests).
- Seven targeted admin/RBAC test suites: 57/57 passed.
- Full API test run: 2,367 passed, 3 failed, 64 skipped; 321 files passed, 7 failed, 7 skipped. All recorded failures were PostgreSQL connection refusal to the disposable local endpoint; these tests are not passed or waived.
- Local authenticated responsive visual check could not launch because Chromium's executable was missing; no screenshot verification of the new UI is claimed. Live review was of the pre-change production UI only.
