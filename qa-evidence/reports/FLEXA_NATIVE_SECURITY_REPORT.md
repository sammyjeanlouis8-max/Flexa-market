# Flexa Native Security Report

## Verified by code review (this run)
- Digital Create Gig remains **draft** with `checkoutEnabled: false`
- Sell drafts keyed by `user.id` to reduce shared-device draft leakage
- No client Gemini API key usage in new digital client
- No new Neon / alternate DB

## Not penetration-tested this run
Authz bypass, IDOR, payment replay, media ownership — **NOT TESTED** interactively.
