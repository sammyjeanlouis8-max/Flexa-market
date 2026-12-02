# Flexa Services — Safety, Verification & Live Monitoring

## Status

Implemented on branch `cursor/flexa-services-safety-8a4a` (stacked on Flexa Services `cursor/flexa-services-marketplace-8a4a`).

## Implemented

### Verification gates
- Browse without KYC remains allowed
- In-person booking create/confirm requires customer **phone verified** + **KYC approved** (reuses platform KYC)
- Professionals must be identity-verified, phone-verified, approved; license required when category `requiresLicense`
- Verified badges only — private documents never public

### Status workflow (server-enforced)
`requested → confirmed → on_the_way → arrived → in_progress → completed`  
Also: `cancelled`, `disputed`  
Legacy aliases normalized (`pending_confirmation`→`requested`, `checked_in`→`arrived`, etc.)  
History logged with actor + timestamp

### Dual PIN
- Start + end PINs hashed (scrypt), single-use, attempt limits, expiry
- Clear PINs delivered once to customer only (never to professionals / admin APIs)
- Recovery creates safety alert + admin issue path

### Live monitoring
- Control Center module: **Live Service Monitoring** → `/admin/services/live`
- Admin/Moderator API: counts + booking detail + alert ack/investigate/escalate/resolve
- 5s client refetch; 60s server monitor for overdue / no-show / long-running

### Safety Center (web + native)
- `/services/safety` and mobile `app/services/safety.tsx`
- Incident report, emergency request (with local-emergency disclaimer), trusted contacts, PIN entry, links to support/block

### Privacy
- Exact customer address to assigned pro only after confirmation when operationally needed
- Live location sessions scoped to active booking with consent + auto end
- Safety audit logs for sensitive admin actions

## Database migrations (additive)
`services_booking_pins`, `services_safety_alerts`, `services_incidents`, `services_trusted_contacts`, `services_live_location_sessions`, `services_safety_audit_logs`, booking columns (`booking_ref`, `expected_end_at`, verification snapshots, etc.), status backfill

## Tests (this environment)
| Suite | Result |
|---|---|
| `servicesSafety.smoke.test.ts` | Pass |
| `servicesRoutes.smoke.test.ts` | Pass |
| Combined | **23/23** |

## Screenshots (actual, this environment)
Captured against local Vite (`http://127.0.0.1:5173`) without staff auth:

| Artifact | Result |
|---|---|
| `services_hub_safety_entry_desktop.png` | Hub shows **Safety** nav + Safety Center banner |
| `live_monitoring_desktop.png` | `/admin/services/live` admin shell; **“Moderator or admin access required.”** |
| `safety_center_desktop.png` / `safety_center_mobile.png` | `/services/safety` → login wall (auth required) |
| `booking_pins_desktop.png` | PIN route → login wall |
| `safety_hub_to_center_to_live_walkthrough.webm` | Hub → Safety login → Live Monitoring gate |

Populated PIN / live booking / alert dashboards were **not** captured (no authenticated admin/customer session + live DB).

## App Store / Google Play policy check (official sources reviewed)
- **Apple App Review Guidelines** — UGC requires filtering, reporting, blocking, published contact info (1.2); account deletion in-app (5.1.1(v)); location only when relevant with consent/alternatives (5.1.5). Sources: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [Account deletion](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/).
- **Google Play Developer Program Policy** (eff. Apr 10, 2025) — UGC moderation + report/block; account deletion in-app **and** web; location minimum scope / not for ads-only. Sources: [Developer Program Policy](https://support.google.com/googleplay/android-developer/answer/16070163), [User Data](https://support.google.com/googleplay/android-developer/answer/10144311), [UGC](https://support.google.com/googleplay/android-developer/answer/9876937).
- Flexa Services Safety Center + existing platform report/block/account-deletion paths align with these themes; store submission still needs legal/privacy form review. No new wallet/payment methods added.

## Deployment
- PR: https://github.com/sammyjeanlouis8-max/Flexa-market/pull/326 (stacked on #325)
- DigitalOcean deploy via authorized workflow only after merge to `main`
- Monitor job starts with API boot (`startServicesSafetyMonitor`)
- Status: **not deployed to production from this agent**

## Remaining blockers
1. Depends on Flexa Services marketplace merge (#325)
2. No live DB E2E PIN/monitor tick / authenticated dashboard screenshots in this cloud agent
3. Store submission legal/privacy questionnaire still required before App Store / Play release
4. Human 24/7 emergency staffing is **not** claimed — UI/API disclaimers point to local emergency services
