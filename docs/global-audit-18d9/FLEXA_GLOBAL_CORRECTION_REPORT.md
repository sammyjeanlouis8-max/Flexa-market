# Flexa Market — Global Correction Report

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf`
**Branch:** `cursor/global-system-audit-18d9`
**Date:** 2026-12-01 (America/New_York)

## Corrections implemented

1. Cherry-pick PR #336 — wholesale chat gates, live search/favorites, publish rules.
2. Geo IDOR — country required/matched on public detail for listings, beauty, services, restaurants, autoparts, digital services; favorites fail-closed without country.
3. Autoparts publish — require at least one non-placeholder photo.
4. Publication UX — Beauty and Services portfolio file/camera picker via existing storage upload API; shared mediaUpload helper.
5. Booking concurrency — pg_advisory_xact_lock on beauty appointments and services bookings.
6. PIN attempts — atomic SQL increment with caps.
7. Messaging push — all modules use conversationSourceLabelEn.
8. Video Boost frequency — 30 min same-video cooldown + max 3 auto impressions per 24h; hardExclude on random-video API.
9. Deploy validation — prefer DATABASE_URL over obsolete Neon env name.

## Migrations

None. No destructive schema changes.

## Rollback

Do not merge until authorized. To abandon: delete remote branch `cursor/global-system-audit-18d9` or revert the merge commit on main. No DB migration reverse required for this branch.
