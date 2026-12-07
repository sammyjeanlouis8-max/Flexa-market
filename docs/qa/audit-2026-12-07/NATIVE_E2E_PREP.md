# Native iOS / Android E2E prep

**Device E2E credit this session: 0 / 263 screens**

Static inspection and unit quarantine tests are **not** device E2E.

## Ready locally
- `walletApiQuarantine.test.js` PASS
- `walletRemovalNative.test.js` PASS
- `storeComplianceGaps.test.js` covered in CI #538
- Zero `wallet-monitor` references under `artifacts/mobile`

## Compatible existing builds (prep only — no new builds)
- Use already-shipped TestFlight / internal Android artifacts already on devices
- Reconfirm OTA channel + runtime version match before device pack
- Do **not** create EAS builds or store submissions without explicit authorization

## Blocked for device runs
1. Multi-role secrets (buyer/seller/driver/…) — **BLOCKED** (see `SECRETS_AND_STRIPE_INVENTORY.md`)
2. iOS simulator / TestFlight device not attached to this Cloud Agent
3. Android emulator / physical device not attached
4. No authorization to generate new EAS builds or submit
5. Stripe test-mode keys absent on prod (`pk_live_*` only) — PaymentSheet test pack blocked

## Planned first device pack (when hardware + secrets exist)
1. Cold start → home → search → PDP
2. Native checkout Stripe PaymentSheet (test mode)
3. Messages thread + voice (no translate load assumption)
4. Assert absence of Wallet / Balance / Recharge / Transfer / MonCash / FM Card consumer UI
5. Report / Block flows
6. OTA apply modal (no production submit)

## Evidence policy
Screenshots/recordings from real devices only count toward readiness. Web Puppeteer and static grep do not.
