# Wholesale P0 corrections (post-#443)

See full validation report artifact path used in CI notes and agent artifacts:
`/opt/cursor/artifacts/wholesale-p0-corrections/FINAL_VALIDATION_REPORT.md`

## Summary
- PR #443 was merged; this branch continues P0 fixes.
- FM Card debit + order + inventory are now one PostgreSQL transaction.
- Wholesale lib/routes TypeScript diagnostics cleared; monorepo still has unrelated tsc debt.
- `@stripe/stripe-react-native@0.50.3` + StripeProviderGate added — **new native binaries required**.
- Live Stripe / DO staging / device tests remain **BLOCKED** without Super Admin credentials and hardware.
- No OTA, no prod migrate, no subscription activation, no real charges.
