# Flexa Market — Security Audit

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf` · **Branch:** `cursor/global-system-audit-18d9` · **Date:** 2026-12-01 (America/New_York)

## Scope

Authorized defensive review of auth, RBAC, IDOR/geo, payments, KYC exposure, secrets, uploads. No destructive testing against production.

## Confirmed controls (already on main)

- Auth rate limits (auth/register/otp/password)
- bcrypt hashing with SHA-256 transparent migration
- Stripe webhook signature verification + idempotent event leases
- Admin mark-verified requires Stripe/offline evidence
- KYC document URLs redacted except Super Admin audited access
- Native store UA blocked from wallet cart checkout
- Gemini key server-side only

## Defects corrected this branch

- Cross-country detail IDOR (P0)
- Favorites without country (P0/P1)
- Autoparts publish without photos
- Services PIN attempt races
- Beauty/Services booking races

## Remaining risks

- Viewer boost frequency caps currently client hardExclude (spoofable until server ledger)
- Full BOLA matrix across all routes not exhaustively re-tested
- Admin MFA soft-enrollment only
- No production secret values printed in this run
