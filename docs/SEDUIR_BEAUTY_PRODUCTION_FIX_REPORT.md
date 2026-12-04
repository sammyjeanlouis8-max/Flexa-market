# Séduire Beauty — Production Fix Report

**Branch:** `fix/seduire-beauty-production-final`  
**Base commit:** `bea70d9df0542888cbdbe4095f1911bf8db355bb`  
**Infrastructure preserved:** DigitalOcean App Platform, DigitalOcean PostgreSQL, Wasabi, Stripe, auth, Gemini, messaging. **No Neon.**

## Critical corrections

| Area | Fix |
|---|---|
| Portfolio visibility | Removed hard `.limit(100)` on public portfolio; offset/limit pagination + `hasMore` / `nextOffset`; Load More on web + native |
| Double booking | `pg_advisory_xact_lock` per professional + `btree_gist` exclusion constraint migration `beauty_appointments.no_overlap_exclusion.v1`; SLOT_TAKEN on overlap |
| Reservation expiry | `expireAbandonedBeautyAppointments` + `/beauty/appointments/expire-abandoned` |
| Price validation | `parsePriceMinor` / `parseCurrencyCode` reject NaN/negative/non-finite; never coerce to 0 |
| Payments | `POST /beauty/appointments/:id/verify-payment` reconciles Stripe PI; clients never treat `paid=1` or browser dismiss as paid |
| Native Stripe SDK | Added `@stripe/stripe-react-native@0.50.3` + Expo config plugin |
| Hosted fallback | Returns `pending_verification` on dismiss; no auth tokens in URL |
| Registration | Web logo/cover/gallery (Wasabi), GPS + manual coords; native GPS + AsyncStorage draft; removed Haiti country/GPS defaults |
| Soft holds | Booking inserts `beauty_appointment_reservations` for the payment window so availability readers see the slot |
| Stripe mark-paid race | Transaction + `FOR UPDATE` + conditional payment_status update; lost races skip duplicate notifications |
| GPS privacy | Public business serializer redacts `latitude`/`longitude` when `showPublicAddress` is false |
| Native hub country | Beauty home no longer silent-defaults to `HT` |
| Retry pay | Web + native My Appointments expose retry/refresh that always reconciles via `verify-payment` |

## Automated tests (this environment)

| Suite | Result |
|---|---|
| `beautyProduction.hardening.test.ts` | Pass |
| `beautyConcurrentBooking.test.ts` | Pass (unsafe race vs locked path) |
| `beautyRoutes.smoke.test.ts` | Pass |
| `beautySchedule.test.ts` | Pass |
| `beautyMessaging.smoke.test.ts` | Pass |

See `docs/validation/SEDUIR_BEAUTY_API_TEST_LOG.txt`.

## Remaining blockers (do not claim production-ready)

1. Live Stripe test-mode E2E against DigitalOcean secrets (full/deposit/cancel/fail/duplicate webhook).
2. EAS Android APK/AAB and iOS builds after PaymentSheet SDK link (credentials required).
3. Authenticated screenshot pack (web + native) against staging with real Beauty businesses.
4. Full calendar UX parity (prep buffers / holidays UI) beyond existing hours + exceptions APIs.
5. Identity document private-key hardening audit end-to-end with admin review UI soak.
6. Country availability gate enforcement for Beauty launch markets (beyond removing HT silent defaults).
7. Hosted WebBrowser auth bridge for Stripe return flows that need a signed-in session without tokens in the URL.

## Rollback

```bash
git checkout main
git branch -D fix/seduire-beauty-production-final   # local only
# or revert merge commit after PR merge
```

Startup migration `beauty_appointments.no_overlap_exclusion.v1` is additive (`IF NOT EXISTS`). Dropping the constraint if needed:

```sql
ALTER TABLE beauty_appointments DROP CONSTRAINT IF EXISTS beauty_appointments_pro_no_overlap;
```

**Do not merge or deploy without explicit authorization.**
