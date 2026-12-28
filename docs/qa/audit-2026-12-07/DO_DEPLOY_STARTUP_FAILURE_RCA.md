# RCA — DigitalOcean “startup_failure” (2026-12-07)

## Verdict

**Root cause is GitHub Actions job scheduling, not App Platform runtime crash.**

Live production `https://flexamarket.com/api/healthz` returns **200 `{status:ok}`**.
The last **successful** Actions deploy was `#538` → DO deployment `87152e1f-992a-457f-965e-6c36de74e625` → phase **ACTIVE** (~14:12 America/New_York).

Main tip `07194f1` (fixes `#533`–`#537` + docs `#535`) **never received a deploy run**.

## Evidence

| Run | SHA | Conclusion | Jobs |
|-----|-----|------------|------|
| 47898828697 (#538) | `e16e3e4` | **success** | 1 deploy job; DO ACTIVE + healthz 200 |
| 47899663881 (#537) | `a121726` | **queued** (stuck, 0 jobs) | none assigned |
| 47899774447 (#533) | `35016ee` | **startup_failure** | 0 jobs; created==updated |
| 47899775693 (#536) | `64b994c` | **startup_failure** | 0 jobs; created==updated |
| 47899775977 (#534) | `a461bf2` | **queued** (stuck, 0 jobs) | none assigned |
| tip `07194f1` (#535) | — | **no deploy run created** | — |

`startup_failure` with **zero jobs** means the workflow never started on a runner — there are **no** build/runtime/migration logs to inspect inside DigitalOcean for those runs.

Live probes after #538-only deploy:

- `/api/healthz` → 200
- `/api/auth/me` → 200
- `/api/users/me` → **500** (fix `#534` undeployed)
- `/api/admin/wallet-monitor` → **500** (fix `#536` undeployed)

## Contributing factors

1. Rapid sequential merges onto `main` (~seconds apart).
2. Deploy concurrency group `digitalocean-deploy-refs/heads/main` with **`cancel-in-progress: false`** kept stale queued runs instead of letting tip win.
3. Agent token cannot cancel/re-dispatch workflows (**403**).
4. New PR validation pushes also produced **no** Actions runs while zombies remained queued (repo Actions intake stalled for new work).

## Fix (code)

- Set deploy workflow `cancel-in-progress: true` so a new tip push cancels stale queued/in-progress deploys in the same concurrency group.

## Fix (ops — required now)

1. Cancel stuck queued runs `47899663881` and `47899775977` in GitHub Actions UI.
2. Run workflow **Deploy to DigitalOcean** on `main` with `dry_run=false`, `force_build=true` (deploys tip including `#533`–`#537`).
3. Optionally inject Cloud Agent secret `DO_API_TOKEN` so the agent can call App Platform APIs directly if Actions stays stuck.

## What this is NOT

- Not a Postgres connection failure (healthz + auth/me work).
- Not a missing PORT / Dockerfile regression on the last successful deploy.
- Not an App Platform OOM visible in Actions (no job ever started for the failures).

## Update after #541 merge (America/New_York ~14:35)

`#541` landed `cancel-in-progress: true` on Deploy. **Already-queued** runs created under the old policy remain stuck (`47899663881`, `47899775977`, `47900145721`) and new tip pushes still conclude `startup_failure` with 0 jobs — GitHub Actions intake/runner assignment is still unhealthy.

Production tip content for `#539` nonetheless reached users via **DigitalOcean GitHub auto-deploy** (`last-modified: 2026-12-07 19:24:54 GMT`). Prefer auto-deploy + live probes until Actions recovers; cancel stuck queued runs in the Actions UI before expecting green Deploy workflow runs.
