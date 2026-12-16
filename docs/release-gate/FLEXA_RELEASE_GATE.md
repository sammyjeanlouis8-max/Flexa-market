# Flexa Release Gate

Permanent quality, security, and store-compliance control for Flexa Market.

## Status values

| Status | Meaning |
|--------|---------|
| **PASS** | Verifiable evidence in repo / automated test exit 0 |
| **FAIL** | Confirmed defect or missing required control |
| **MANUAL_REVIEW** | Cannot be proven from git alone (App Store Connect, Play Console, device QA, live secrets) |

Final rollup:

| Final | Meaning |
|-------|---------|
| **READY** | No blocking FAIL (and, in `release` mode, no unapproved critical/high MANUAL_REVIEW) |
| **BLOCKED** | Must not ship store binary / production OTA / claim compliance |

**Never invent PASS.** If a check did not run, it is FAIL or MANUAL_REVIEW with evidence.

## Commands

```bash
# PR / CI (FAIL blocks; MANUAL_REVIEW reported but does not fail the job)
RELEASE_GATE_MODE=pr node scripts/flexa-release-gate/run.mjs

# Pre-store / production OTA release (strict)
RELEASE_GATE_MODE=release \
RELEASE_GATE_APPROVALS=store.asc_privacy_nutrition,store.play_data_safety,store.guideline_links_current,ux.device_visual_qa,music.audd.live_key_configured,sec.identity_docs_staff_gated \
  node scripts/flexa-release-gate/run.mjs --out docs/release-gate/reports
```

Reports:

- `docs/release-gate/reports/FLEXA_RELEASE_GATE_REPORT.md`
- `docs/release-gate/reports/FLEXA_RELEASE_GATE_REPORT.json`

## GitHub Actions

Workflow: `.github/workflows/flexa-release-gate.yml`

- Runs on PRs to `main` and `cursor/**` pushes.
- **Does not** deploy to DigitalOcean, start EAS builds, or publish OTA.
- Mark this workflow as a **required status check** on `main` in branch protection.

## AudD / Flexa Music

- AudD runs **only** on the API (`artifacts/api-server/src/lib/auddClient.ts`).
- Secret: `AUDD_API_TOKEN` in DigitalOcean App Platform (never in the client).
- **AudD no-match is never intellectual-property ownership proof.**
- Publish (`is_active=true`) requires rights attestation + publishable `copyright_status`.
- Disputes / takedowns: `POST /api/music/:id/copyright-dispute`.

## Policy sources

- [Apple App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Google Play Developer Program Policies](https://play.google.com/about/developer-content-policy/)

## Rollback

See [ROLLBACK.md](./ROLLBACK.md).
