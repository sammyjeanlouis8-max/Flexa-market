/**
 * Unit-test bootstrap: satisfy import-time env guards for @workspace/db / auth.
 * Does NOT start Postgres. Integration tests that actually query still fail
 * clearly when no database is reachable (ECONNREFUSED).
 */
process.env.DATABASE_URL ??= "postgres://flexa_test:flexa_test@127.0.0.1:5432/flexa_test";
process.env.SESSION_SECRET ??= "flexa-unit-test-session-secret-do-not-use-in-prod";
