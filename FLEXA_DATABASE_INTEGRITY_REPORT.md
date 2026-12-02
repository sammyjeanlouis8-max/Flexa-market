# Flexa Market — Database Integrity Report

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf` · **Date:** 2026-12-01 (America/New_York)

## Architecture

- DigitalOcean PostgreSQL via DATABASE_URL
- Additive startup migrations in artifacts/api-server/src/lib/migrations.ts
- Drizzle schemas under lib/db/src/schema

## Observations

| Topic | Status |
|-------|--------|
| Stripe webhook idempotency | Present with lease reclaim |
| Listing stock decrement | Conditional UPDATE / FOR UPDATE paths exist |
| Beauty/Services booking overlap | Application advisory locks added; DB EXCLUDE still absent |
| Soft-delete messages | Unread excludes is_deleted (main) |
| Admin queue indexes | Additive indexes from Super Admin audit |

## This branch migrations

None. No production DDL executed.
