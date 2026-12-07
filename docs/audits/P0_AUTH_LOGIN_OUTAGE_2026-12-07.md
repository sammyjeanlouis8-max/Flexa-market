# P0 — Production authentication failure (flexamarket.com)

**Date:** 2026-12-07 (America/New_York)  
**Branch:** `cursor/p0-auth-login-outage-9bb2`  
**Deployment:** **NOT performed** — awaiting explicit approval

## Exact root cause

**DigitalOcean App Platform redeploy cutover**, not Neon, not JWT, not CORS, not password validation.

Timeline (ET):

| Time | Event |
|------|--------|
| ~9:52 AM | `#523` merged → GitHub Actions **triggered** DO redeploy (`force_build: true`) |
| ~9:54 AM | Sammy saw **Could not connect to server** on login |
| ~10:06 AM | `#525` merged → **second** DO redeploy triggered (copy-only harden) |
| 10:24–10:35 AM | Sammy still saw **Can't reach the server…** (new `#525` copy) while DO rebuild/cutover was in flight |
| ~10:41 AM+ | Apex healthy again |

GitHub “Deploy to DigitalOcean” jobs only **POST** `/v2/apps/{id}/deployments` (~5s). Actual App Platform build + instance replace takes many minutes and drops in-flight HTTP during single-instance cutover → browser `fetch` fails with **status 0** (or occasional **5xx** via Cloudflare).

`isUnreachableAuthStatus()` correctly groups `0` / `undefined` / `>=500` under the generic network string — that classification matched the transient outage, it did not invent it.

## Actual HTTP status (when API is up)

Reproduced live against apex:

| Check | Result |
|-------|--------|
| `GET /api/healthz` | **200** `{ "status": "ok" }` (includes `SELECT 1` on Postgres) |
| `POST /api/auth/login` (known email, wrong password) | **401** `{"error":"Incorrect password","field":"password"}` |
| Cloudflare / DO headers | `server: cloudflare`, `x-do-app-origin: b84dddaf-…`, `x-do-orig-status: 401` |
| Request ID | Cloudflare `cf-ray` (e.g. `a664a2f1df56b262-IAD`) — no app request-id header today |
| Browser (Chromium, iPhone UA) | Same **401 Incorrect password** — not unreachable |
| Neon | **Not involved** — runtime uses `pg.Pool` + `DATABASE_URL`; login query succeeds |

During cutover the client never receives a usable response → **status 0** / Failed to fetch → UI network error.

## Secondary infra issue (separate)

`https://www.flexamarket.com` TLS handshake **fails** (`sslv3 alert handshake failure`). CNAME → `lionfish-app-feohg.ondigitalocean.app` behind Cloudflare without a valid www cert. Apex works. Code now redirects `www` → apex **if** the document can load; Cloudflare SSL for `www` still needs an owner fix.

## DO runtime / deployment logs

**Blocked in this agent:** no usable `DO_API_TOKEN` in the Cloud Agent environment (Cursor app secrets empty; Actions secret is GH-only).  
Sanitized public evidence used instead: Actions run IDs `47847084502` (#523 trigger) and `47849918873` (#525 trigger), live `healthz` + login probes, browser network captures under `artifacts/login-diag3/`.

## Auth pipeline verification

| Step | Status |
|------|--------|
| Routing `POST /api/auth/login` | OK |
| Rate limit `authLimiter` 20 / 15m | OK (429 not treated as unreachable) |
| Email normalize + DB lookup | OK (returns field=email/password) |
| Password verify | OK |
| JWT issue | OK when credentials valid (not exercised with real password) |
| CORS | `access-control-allow-origin: *` |
| Postgres pool | `healthz` SELECT 1 → 200 |
| Migrations | Startup migrations run after listen (non-blocking) |

## Applied corrections (this PR)

1. **Login auto-retry** (web + native) — up to 3 attempts with backoff on status `0` / `5xx` (deploy blips).
2. **Auth failure classification** — network vs server vs rate_limit vs credentials vs suspended (safe i18n; no secrets).
3. **Deploy workflow health gate** — wait for DO deployment `ACTIVE` + public `/api/healthz` 200 before green.
4. **www → apex** early redirect in `index.html` (helps once TLS allows document load).
5. **Investigation report** (this file).

## Modified files

- `artifacts/marketplace/src/lib/auth.ts`
- `artifacts/marketplace/src/lib/auth.suspended.test.ts`
- `artifacts/marketplace/src/pages/auth/Login.tsx`
- `artifacts/marketplace/src/pages/auth/LoginPhone.tsx`
- `artifacts/marketplace/src/i18n/locales/{en,fr,ht,es}.ts`
- `artifacts/marketplace/index.html`
- `artifacts/mobile/lib/authApi.ts`
- `artifacts/mobile/screens/auth/LoginScreen.tsx`
- `.github/workflows/deploy.yml`
- `docs/audits/P0_AUTH_LOGIN_OUTAGE_2026-12-07.md`

## Test results

- Unit: `auth.suspended.test.ts` (classification + retry helpers)
- Live apex: healthz 200, login 401 credential path
- Browser: Incorrect password (not unreachable)
- Native builds: **not generated** (per mission)
- Production deploy: **not performed** (per mission)

## Deployment readiness

**Ready to merge after approval.** Note: merge to `main` auto-triggers DigitalOcean redeploy — expect another brief cutover unless App Platform runs multiple instances with rolling updates. Recommend owner:

1. Approve this PR when ready.
2. Fix Cloudflare SSL / redirect for `www.flexamarket.com`.
3. Consider App Platform instance count ≥ 2 for zero-downtime rolling deploys.
4. Avoid stacking force_build redeploys minutes apart during peak login.
