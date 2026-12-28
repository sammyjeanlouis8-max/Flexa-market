# Flexa Market — Neon vs DO Live Infrastructure Verification

**Date:** 2026-12-07 (America/New_York)  
**Mode:** Read-only. No Neon delete/suspend, no infra mutation, no migrations, no agent-initiated deploy.  
**Continues:** `docs/audits/NEON_VS_DIGITALOCEAN_P0_AUDIT_2026-12-07.md` (#519)

## Executive answers

| Question | Result |
|----------|--------|
| Is production exclusively using DigitalOcean PostgreSQL? | **UNVERIFIED (hostname)** + **PASS (App Platform liveness)** |
| What is generating Neon charges ($4.25 / 40.08h)? | **UNVERIFIED** — no Neon API/console access on this agent |
| Does Neon contain unique/important data? | **UNVERIFIED** — no DB compare possible |
| Can Neon be safely decommissioned? | **NOT YET** — needs live host + Neon empty/unique-data confirmation + explicit Sammy approval |
| Corrective actions now | Mount read-only `DO_API_TOKEN` + Neon API key on Cursor Cloud Agent env; re-run verification |

## Access attempt (this agent)

| Probe | Result |
|-------|--------|
| Process env `DO_*` / `NEON_*` / `DATABASE_URL` | **Absent** |
| `doctl` / `neonctl` | **Not installed** |
| Cursor `list-available-secrets` | Only `FLEXA_TEST_*` account names; **no** DO/Neon/DB secrets |
| `GET https://api.digitalocean.com/v2/apps` (no token) | **401** Unauthorized |
| `GET https://console.neon.tech/api/v2/projects` (no token) | **401** |
| `gh` Actions secrets/variables list | **403** Resource not accessible by integration |
| `gh workflow dispatch` (dry-run deploy) | **403** |
| Production `GET /api/healthz` | **200** `{"status":"ok"}` + `x-do-app-origin` |
| GitHub Actions Deploy after #520 merge (run `47824634139`) | **PASS** — `DO_APP_ID=4a94f9b4-6ede-453e-9e8c-f1439d3ade6d`, DigitalOcean HTTP **200**, deployment id accepted |

**Conclusion:** Authorized DO credentials exist in **GitHub Actions** (proven by successful App Platform deploy calls) but are **not mounted** into this Cloud Agent VM. Neon credentials are not available here at all.

## Verification matrix

| Check | Status | Evidence |
|-------|--------|----------|
| Agent can call DO App Platform API | **FAIL (unavailable)** | No `DO_API_TOKEN` in agent |
| Actions can call DO App Platform | **PASS** | Deploy logs run `47824634139` |
| Prod API DB liveness | **PASS** | `/api/healthz` → ok (`SELECT 1`) |
| Prod `DATABASE_URL` host = `*.ondigitalocean.com` | **UNVERIFIED** | Secret not readable; App Platform SECRET values not exposed to this agent |
| Staging / preview DB env | **UNVERIFIED** | No staging credentials |
| Neon projects / compute / connections | **UNVERIFIED** | No Neon API key |
| Neon ↔ DO integrity compare | **UNVERIFIED** | No Postgres connections |
| Repo code exclusive of Neon client | **PASS (code)** | See #519; unused `@neondatabase/serverless` residue may remain |

## Minimum read-only permissions required

Do **not** paste values into chat. Add via Cursor Cloud Agent **Environment Secrets** / dashboard:

1. **`DO_API_TOKEN`** — DigitalOcean personal access token, scopes ideally:
   - Read Apps
   - Read Databases  
   (Write/Delete **not** required for this audit.)
2. **`NEON_API_KEY`** — Neon API key with project/org **read** (no delete).
3. Optional: **`DATABASE_URL`** — prefer a **read-only** Postgres role / staging URL for count compares (full production URL only if no safer alternative). Never echo full URL in chat; agent will report **hostname only**.

With those mounted, re-ask: “re-run Neon vs DO live verification.”

### What the next run will do (still read-only)

- `GET /v2/apps/4a94f9b4-6ede-453e-9e8c-f1439d3ade6d` — confirm `DATABASE_URL` key present; if value visible only as SECRET type, use Databases API for cluster public hostname.
- `GET /v2/databases` / cluster `8b91b8cf-cce1-4e70-9535-42ac71ee8a46` (documented) — status online.
- Neon API: list projects, branches, consumption for Dec 1–7, last activity.
- If DB URLs available: `SELECT current_database()`, table counts for critical tables — **no** customer PII dumps.

## Note on #520 deploy

Merge of the API wiring fix PR already triggered Actions → DigitalOcean deployment (HTTP 200). That is independent of this verification and does not grant this agent env-var read access.

## Explicit non-actions

- Did not delete/suspend/modify Neon  
- Did not change DO App Platform env  
- Did not run migrations  
- Did not expose credentials  
- Did not request secret values in chat  

