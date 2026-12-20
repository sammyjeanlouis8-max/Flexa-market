# Auto Parts checkout regression tests

Run from the repo root with Node 24. Use a temporary directory to avoid changing workspace dependencies. The fixture extracts the checkout and acceptance handlers and Stripe order functions from the working tree. It uses the repository's Drizzle columns with simplified PGlite tables. Authentication, logging, storefront visibility, currency policy, delivery creation and Stripe are stubbed. No production services or credentials are used.

```sh
set -eu
testdir=$(mktemp -d)
cp scripts/qa/autoparts/*.mjs "$testdir/"
node "$testdir/build.mjs"
cd "$testdir"
npm install --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3 drizzle-orm@0.45.4
node check.mjs
```

The amount and currency mismatch cases intentionally log errors. Expect sixteen PASS lines. The fixture also exercises web cart storage with an in-memory localStorage substitute and verifies engine and trim on the same approved fitment row. This single-connection fixture checks rollback, state transitions and sequential replay. Test concurrent sessions on PostgreSQL and asynchronous Stripe events in staging before rollout.