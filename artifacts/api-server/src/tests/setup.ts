/**
 * Vitest setup for unit tests that import @workspace/db (or auth helpers)
 * without intentionally connecting to Postgres.
 *
 * Real DB integration suites still fail clearly when Postgres is unreachable —
 * this only satisfies import-time env checks.
 */
process.env.DATABASE_URL ??= "postgres://user:pass@127.0.0.1:5432/flexa_vitest";
process.env.SESSION_SECRET ??= "vitest-only-session-secret-not-for-production";
