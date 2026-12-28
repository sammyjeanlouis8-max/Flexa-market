# Flexa Release Gate Report

**Generated:** 2026-12-17T17:19:42.684Z
**Commit:** `50e999ed4`
**Mode:** `release`
**Final status:** **BLOCKED**
**Note:** Release mode: FAIL or unapproved critical/high MANUAL_REVIEW blocks release.

| Status | Count |
|--------|------:|
| PASS | 37 |
| FAIL | 0 |
| MANUAL_REVIEW | 4 |

## Blockers (4)

### store.asc_privacy_nutrition — App Store Connect Privacy Nutrition Labels verified
- **Status:** MANUAL_REVIEW · **Severity:** critical
- **Evidence:** No automated access to App Store Connect from CI. Requires Sammy/console sign-off.
- **Remediation:** Complete ASC privacy answers to match actual data collection; set RELEASE_GATE_APPROVALS=store.asc_privacy_nutrition after review.

### store.play_data_safety — Google Play Data Safety form verified
- **Status:** MANUAL_REVIEW · **Severity:** critical
- **Evidence:** No automated access to Play Console from CI. Requires console sign-off.
- **Remediation:** Align Data Safety with cameras/mic/location/payments; approve id store.play_data_safety.

### store.guideline_links_current — Apple & Google policy pages reviewed for current rules
- **Status:** MANUAL_REVIEW · **Severity:** high
- **Evidence:** Sources: https://developer.apple.com/app-store/review/guidelines/ and https://play.google.com/about/developer-content-policy/
- **Remediation:** Confirm no new guideline deltas since last release notes; approve id store.guideline_links_current.

### ux.device_visual_qa — Device visual QA of iOS/Android/Web first-run flows
- **Status:** MANUAL_REVIEW · **Severity:** high
- **Evidence:** Cannot certify UI polish without device/browser walkthrough.
- **Remediation:** Smoke home, checkout, music upload, delete-account, Signalements; approve ux.device_visual_qa.

## All findings

- **[PASS]** `sec.secrets.scan` (info) — No high-confidence secret literals in scanned source
- **[PASS]** `sec.secrets.env_docs` (medium) — Secure secrets setup documentation present
- **[PASS]** `store.account_deletion` (critical) — In-app account deletion entry points exist (native + web)
- **[PASS]** `store.account_deletion.api` (critical) — DELETE /users/me account deletion API exists
- **[PASS]** `store.digital_purchase_guard` (critical) — Native digital-purchase guard middleware present
- **[PASS]** `store.iap_restore` (high) — RevenueCat restorePurchases bridge present
- **[PASS]** `store.privacy_terms_in_app` (high) — Privacy / legal surfaces exist in native app
- **[PASS]** `store.music_rights_attestation_ui` (high) — Music upload requires rights attestation UI
- **[PASS]** `store.checklist_doc` (medium) — Native store compliance checklist document present
- **[MANUAL_REVIEW]** `store.asc_privacy_nutrition` (critical) — App Store Connect Privacy Nutrition Labels verified
- **[MANUAL_REVIEW]** `store.play_data_safety` (critical) — Google Play Data Safety form verified
- **[MANUAL_REVIEW]** `store.guideline_links_current` (high) — Apple & Google policy pages reviewed for current rules
- **[PASS]** `music.audd.backend_client` (critical) — AudD client exists server-side only
- **[PASS]** `music.audd.copyright_gate_lib` (critical) — musicCopyrightGate library present (no-match ≠ ownership)
- **[PASS]** `music.audd.no_match_not_ownership` (critical) — Gate code documents that AudD no-match is not IP ownership proof
- **[PASS]** `music.audd.no_client_sdk` (critical) — No AudD API usage in native/web clients
- **[PASS]** `music.publish_blocked_without_rights` (critical) — Admin music approve path enforces copyright / rights gate
- **[PASS]** `music.disputes_takedown_routes` (high) — Copyright dispute / takedown API surfaces exist
- **[PASS]** `music.audd.live_key_configured` (high) — AUDD_API_TOKEN configured in production secrets
- **[PASS]** `music.artist_agreement.template_v1` (critical) — Artist licensing agreement template v1.0 present
- **[PASS]** `music.artist_agreement.service` (critical) — Artist agreement sign/store/gate service present
- **[PASS]** `music.artist_agreement.canonical_clauses` (critical) — Agreement v1.0 includes license, US territory, §10 AudD, §13 royalties, Schedule A
- **[PASS]** `music.artist_agreement.api_gates` (critical) — Upload/register gated on signed agreement; Schedule A attach wired
- **[PASS]** `music.artist_agreement.migration` (high) — music_artist_agreements / music_agreement_recordings migration present
- **[PASS]** `music.artist_agreement.web_sign_ui` (high) — Web e-sign UI for artist licensing agreement
- **[PASS]** `music.artist_agreement.native_sign_ui` (high) — Native e-sign UI for artist licensing agreement
- **[PASS]** `sec.rbac_tests` (high) — RBAC guard unit tests present
- **[PASS]** `sec.require_role_helpers` (critical) — requireRole / hasRole staff authorization helpers exist
- **[PASS]** `infra.wasabi_env_only` (critical) — Wasabi credentials loaded from environment (no hardcoded keys)
- **[PASS]** `infra.postgres_do_not_neon` (high) — API does not hardcode Neon host (DigitalOcean Postgres stance)
- **[PASS]** `infra.do_health_live` (medium) — Production API health reachable (flexamarket.com)
- **[PASS]** `sec.native_wallet_monitor_quarantine` (high) — Native shell does not deep-link wallet-monitor admin
- **[PASS]** `sec.identity_docs_staff_gated` (high) — Identity / verification admin surfaces are staff-gated (code presence)
- **[PASS]** `ux.webview.native_screens_clean` (info) — Native app screens do not embed WebView/SafeWebView
- **[PASS]** `ux.safewebview_component_isolated` (low) — SafeWebView component exists but is not imported by screens
- **[PASS]** `ux.admin_signalements_native` (medium) — Moderator Signalements native screen present
- **[MANUAL_REVIEW]** `ux.device_visual_qa` (high) — Device visual QA of iOS/Android/Web first-run flows
- **[PASS]** `test.music_copyright_gate` (info) — Unit: musicCopyrightGate semantics
- **[PASS]** `test.music_artist_agreement` (info) — Unit: music artist agreement template v1.0
- **[PASS]** `test.release_gate_self` (info) — Unit: release gate helper tests
- **[PASS]** `test.store_compliance_gaps` (info) — Unit: native storeComplianceGaps suite

## Manual approvals

None. Set `RELEASE_GATE_APPROVALS=id1,id2` only after human sign-off.

## Corrections applied this PR

- Added Flexa Release Gate runner + GitHub Actions workflow (no deploy/OTA).
- Added backend-only AudD client + musicCopyrightGate (no-match ≠ ownership).
- Blocked admin music bulk approve without rights/copyright clearance.
- Added copyright dispute/takedown API + migrations for scans/disputes.
- Fixed music_tracks.copyright_status default toward unverified for new rows.
