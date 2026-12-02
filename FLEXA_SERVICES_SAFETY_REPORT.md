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

## Screenshots
Local Vite UI screenshots for Safety Center / Live Monitoring require auth + API. Capture after DigitalOcean deploy with staff login. Do not fabricate populated monitoring dashboards.

## Deployment
- Merge/stack after Flexa Services PR #325
- DigitalOcean deploy via authorized workflow on `main`
- Monitor job starts with API boot (`startServicesSafetyMonitor`)

## Remaining blockers
1. Depends on Flexa Services marketplace merge (#325)
2. No live DB E2E PIN/monitor tick in this cloud agent
3. App Store / Play policy review checklist documented but not a substitute for legal/store submission review
4. Human 24/7 emergency staffing is **not** claimed — UI/API disclaimers point to local emergency services
