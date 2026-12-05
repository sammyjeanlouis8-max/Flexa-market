# Flexa Market iOS TestFlight Delivery Report

**Date:** 2026-12-05 (America/New_York)  
**Goal:** Internal TestFlight availability (not public App Store release)

## Corrections completed (merged)

| Item | Status |
| --- | --- |
| PR #382 production audit (wallet→orders, support no-voice, restaurant pay, preflight) | **Merged** → `main` `058ec793` |
| PR #383 iOS buildNumber bump + ASC submit profile | **Merged** → `main` |
| CI `Verify iOS release inputs` | **PASS** (lockfile sync + tsx-free TS tests) |
| Wallet / FM Card / BNPL / agents on native | **Redirect to `/orders`** — no wallet UI |
| DigitalOcean / PostgreSQL / Wasabi / Stripe | **Preserved** (no Neon) |

## Test results (pre-build)

| Check | Result |
| --- | --- |
| `release-preflight.mjs` | PASS (buildNumber 109) |
| `run-mobile-tests.mjs` (18 files) | PASS |
| Mobile TypeScript | PASS |
| Expo Doctor | 18/18 PASS |
| Wallet removal regression | PASS |
| Real iOS Simulator / Android emulator | **NOT AVAILABLE** in Cloud Agent |

## iOS version / build

| Field | Value |
| --- | --- |
| Version (`CFBundleShortVersionString`) | **1.0.1** |
| Build (`CFBundleVersion`) | **109** |
| Bundle ID | `com.flexamarket.mobile` |
| ASC App ID | `6754947270` |
| EAS profile | `production` |
| Git commit used by EAS | `2f92274c` (buildNumber bump after #382) |

## EAS build

- **Status:** FINISHED  
- **URL:** https://expo.dev/accounts/muelsa89/projects/mobile/builds/fcfd0e9b-776d-4844-bc22-012b02ce357e  
- **IPA:** https://expo.dev/artifacts/eas/HBCwSslOrKZAwSg1SB-xJvwxzmlL9wjNHfqDNpjEf_8.ipa  

## App Store Connect submission

- **Status:** FINISHED (uploaded to ASC)  
- **URL:** https://expo.dev/accounts/muelsa89/projects/mobile/submissions/fbe94e57-cf67-447c-b19b-58cd43d921d0  
- **Completed:** 2026-12-05T07:49:21Z  
- **Public App Store review:** **NOT submitted** (TestFlight / ASC processing only)

## TestFlight availability

- IPA successfully delivered to App Store Connect for app `6754947270`.
- Apple’s TestFlight processing usually takes additional minutes after ASC upload.
- Monitor: https://appstoreconnect.apple.com/apps/6754947270/testflight/ios  
- Once processing completes, build **109** appears under TestFlight → iOS for internal testers.

## Remaining issues

1. Real-device functional QA still pending (Cloud Agent has no iOS Simulator).
2. Apple-side TestFlight “Ready to Test” state must be confirmed in App Store Connect UI / TestFlight app after processing completes.
3. Eight obsolete layout/photo/music unit tests remain outside the release preflight suite (P2).

## Decision

- **Internal TestFlight binary:** delivered to ASC (build 109).  
- **Public App Store release:** **not submitted** (per instructions).
