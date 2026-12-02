# Flexa Native Functional Test Report

**Starting commit:** `522bed80479221e5adf574501554e81bf469e06a`  
**Environment:** Cloud agent VM (no physical Android/iOS devices attached for camera/push)

## Executed
| Test | Result | Notes |
|---|---|---|
| `nativeParity.smoke.test.ts` | RUN locally after commit | Camera/draft/digital route assertions |
| `publicationPhotoForms.smoke.test.ts` | Already on main | Web publication Wasabi wiring |
| Website reference screenshots | PARTIAL | flexamarket.com / local vite where available |
| Android emulator interactive E2E | **NOT TESTED** | No emulator session completed this run |
| iOS simulator interactive E2E | **BLOCKED / NOT TESTED** | No Xcode/signing in this Linux VM |
| Staging DB publish persistence | **NOT TESTED** | No isolated seller credentials exercised |
| Stripe native payment charge | **NOT TESTED** | Not executed |

## Failed / blocked
- Physical camera, microphone, GPS, push notifications: **NOT TESTED**
- Maestro flows: **NOT TESTED** (framework may exist; not run)
- Full 315-route click-through: **NOT TESTED**

## Conclusion
This report documents **code inventory + targeted parity implementations**. It does **not** certify full native feature parity.

**Final commit:** `959bb2bb3215030cc20ea1d748bfeedb1b3ec73c`
