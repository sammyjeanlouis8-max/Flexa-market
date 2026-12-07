# Flexa Market — Neon vs DigitalOcean PostgreSQL P0 Audit

**Date:** 2026-12-07 (America/New_York)  
**Scope:** Investigation only. No Neon delete/suspend, no infra deploy, no native builds, no secrets exposed.  
**Owner report:** Neon Dec 1–7, 2026 — $4.25 · 40.08 compute hours · 0.06 GB storage · 0.3 GB transfer.

## Executive determination

**Can Neon be permanently disconnected and deleted without affecting Flexa Market?**

**Not yet proven safe.** Application **source code on `main` no longer uses a Neon client** and production `/api/healthz` proves a live Postgres via DigitalOcean App Platform. This agent **could not read** App Platform `DATABASE_URL` hostname or Neon console activity, so the live secret target and the exact bill source remain **UNVERIFIED**. After owner confirms DO hostname + Neon has no unique required data, Neon may be suspended/deleted with explicit approval.

## Verification matrix

| Check | Status | Evidence |
|-------|--------|----------|
| Repo runtime uses Neon client | **PASS (absent)** | `lib/db/src/index.ts` = `pg.Pool` + `drizzle-orm/node-postgres` only; no `@neondatabase` imports in `.ts/.js` |
| Hardcoded `neon.tech` URLs | **PASS (absent)** | Full-repo search: no connection strings; lockfile peer path names only |
| GitHub Actions wires Neon | **PASS (no refs)** | `.github/workflows/*` has no `DATABASE_URL` / `NEON` / postgres secret usage |
| Cursor cloud agent → Neon | **PASS (no URL)** | No `DATABASE_URL` / `NEON_*` / `POSTGRES_*` in agent env; Cursor app secrets are test-account names only |
| Production Postgres reachable | **PASS** | `GET https://flexamarket.com/api/healthz` → `200 {"status":"ok"}` (`SELECT 1`); `x-do-app-origin` present |
| Prod `DATABASE_URL` host is `ondigitalocean.com` | **UNVERIFIED** | No `DO_API_TOKEN` in agent; healthz does not expose host |
| Exact source of Neon 40.08h / $4.25 | **UNVERIFIED** | No Neon API/console credentials here |
| Neon has unique data vs DO | **UNVERIFIED** | Cannot query either DB; 0.06 GB storage suggests leftover/dev |
| Residual Neon tooling in repo | **FAIL (residue)** | Unused `@neondatabase/serverless` dep; `validate-deploy.ts` still accepts/checks `NEON_DATABASE_URL` |

## Neon-related findings (every detection)

### F1 — Unused `@neondatabase/serverless` dependency — Medium
- **Where:** `lib/db/package.json` (+ `pnpm-lock.yaml` peer resolution with drizzle)
- **Also listed:** `ws` in `lib/db` (historically for Neon WebSocket pool; unused by current `index.ts`)
- **Risk:** Does not open Neon by itself; keeps SDK installed and confuses audits

### F2 — `validate-deploy` still accepts Neon env — Medium
- **Where:** `scripts/src/validate-deploy.ts`
  - `DB_URL = DATABASE_URL ?? NEON_DATABASE_URL`
  - SSL branch on `neon.tech`
  - `envCheck(..., "NEON_DATABASE_URL")`
- **Risk:** A local/CI export of `NEON_DATABASE_URL` can make validation connect to Neon

### F3 — Historical Neon dual-path client (removed) — Low / historical
- **When:** commit `708e472d8` (2026-08-11) removed `isNeon` / `NeonPool` / `drizzle-orm/neon-serverless`
- **Prior:** WebSocket Neon pool when URL matched `neon.tech` / `.neon.` / `neondb`
- **Also:** `f21e56da3` (2026-05-29) removed `DATABASE_URL=$NEON_DATABASE_URL` override in Replit `artifact.toml` (was clearing real secret)

### F4 — Comment residue — Low
- **Where:** `artifacts/api-server/.replit-artifact/artifact.toml` comments about `NEON_DATABASE_URL`
- **Runtime args:** plain `node ... dist/index.mjs` (inherits platform `DATABASE_URL`)

### F5 — Documented DO production intent — Info (not live proof)
- **Where:** `.agents/memory/flexa-do-production.md`, `docs/FLEXA_GLOBAL_PRODUCTION_FINALIZATION_REPORT.md`
- **Claims:** App `4a94f9b4-6ede-453e-9e8c-f1439d3ade6d`, DB `flexa-market-db` (`8b91b8cf-cce1-4e70-9535-42ac71ee8a46`), nyc1
- **Status:** Documented — **UNVERIFIED** via DO API this run

## Environments

| Environment | Neon connection? | Status |
|-------------|------------------|--------|
| Production (flexamarket.com / DO App Platform) | Not proven; intended DO | UNVERIFIED host / PASS liveness |
| This Cursor cloud VM | No | PASS |
| Staging / preview DB | Not found in workflows | UNVERIFIED |
| GitHub Actions | No workflow DB wiring | PASS (config); secret *names* 403 to integration |
| Vitest / unit tests | `postgres://localhost:...` fallbacks | PASS |
| Neon billing project | Still consuming compute (owner report) | FAIL (unauthorized spend) |

## Runtime evidence (production)

- `GET /api/healthz` → `{"status":"ok"}` (route runs `pool.query("SELECT 1")`)
- Headers include DigitalOcean App Platform origin + Cloudflare
- `GET /api/listings?country=HT&limit=1` returns listing JSON (DB-backed)
- Response bodies do **not** contain `neon.tech` or `ondigitalocean` hostnames

## Dockerfile / deploy path

- `Dockerfile` for API: builds with pnpm; runtime `CMD node ./dist/index.mjs`
- No baked `DATABASE_URL`; expects platform secret
- `.github/workflows/deploy.yml` triggers DO App Platform redeploy via `DO_API_TOKEN` (does not set DB URL)

## Neon usage / charge attribution

**UNVERIFIED** exact clients. Billing shape interpretation (hypothesis only):

- ~40 compute hours over 7 days ≈ always-on or frequently woken compute
- 0.06 GB storage is inconsistent with a full Flexa production corpus → leftover/dev project more likely than active prod primary

Possible residual wake sources to check in Neon console (owner): autosuspend off, dashboard queries, forgotten local `.env`, old Replit/CI secrets, third-party tools.

## Data integrity / unique Neon data

**UNVERIFIED.** Do **not** delete Neon until owner compares (row counts / max IDs for `users`, `listings`, `orders`, etc.) or confirms Neon is empty/dev-only.

Wasabi, Stripe, Gemini, auth, messaging are **independent** of Neon delete.

## Safe remediation (ordered)

1. **Owner (read-only):** App Platform → API service env → confirm `DATABASE_URL` hostname contains `ondigitalocean.com` (share hostname only).
2. **Owner (read-only):** Neon console → compute status, last activity Dec 1–7, connection IPs; export if unsure.
3. **Code cleanup PR (recommended, non-destructive):** remove `@neondatabase/serverless` + unused `ws` from `lib/db`; purge `NEON_DATABASE_URL` / `neon.tech` from `validate-deploy.ts`.
4. **Only with explicit Sammy approval after 1–3:** suspend then delete Neon project.

## Explicit non-actions this audit

- Did not delete/suspend/modify Neon
- Did not change DO App Platform env or deploy infra
- Did not create another database
- Did not expose credentials
- Did not interrupt native UI correction batches with runtime DB changes

## Evidence anchors

- `lib/db/src/index.ts` (current)
- git `708e472d8`, `f21e56da3`, `a0402b9cb`
- `scripts/src/validate-deploy.ts`
- `artifacts/api-server/src/routes/health.ts`
- `artifacts/api-server/.replit-artifact/artifact.toml`
- `.github/workflows/deploy.yml` and sibling workflows
- `Dockerfile`
- Production probe: `https://flexamarket.com/api/healthz`
- `.agents/memory/flexa-do-production.md`
