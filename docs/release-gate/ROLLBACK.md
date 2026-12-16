# Flexa Release Gate — Rollback

## If a bad gate change ships

1. Revert the merge commit on `main` (or open a revert PR).
2. Do **not** delete the workflow file without replacing the required check — branch protection may block merges.
3. Restore prior music publish behavior only by reverting `music.ts` bulk-approve + `musicCopyright*` libs together.

## If AudD / copyright gate falsely blocks artists

1. Super Admin may set `forceStaffOverride: true` on `POST /api/admin/music/bulk-action` **only** after documenting license evidence.
2. Prefer setting `copyright_status` to `cleared_with_docs` + `rights_attested` via `PUT /api/admin/music/:id/copyright` instead of override.
3. Open a dispute row for audit trail.

## If OTA / store submit was blocked incorrectly

1. Re-run gate in `RELEASE_GATE_MODE=release` with explicit `RELEASE_GATE_APPROVALS=…` after human review.
2. Never set approvals for checks that were not actually reviewed.

## Infrastructure

- No extra database was created (tables live in existing DigitalOcean Postgres).
- Dropping `music_copyright_scans` / `music_copyright_disputes` is optional and not required for rollback of app code.
