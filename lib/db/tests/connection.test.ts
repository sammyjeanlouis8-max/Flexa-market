import { test } from "node:test";
import assert from "node:assert/strict";
import { databaseConnection } from "../src/connection.ts";

test("local test connections stay local and explicit TLS is honored", () => {
  assert.equal(databaseConnection("postgres://localhost/catalog").ssl, false);
  assert.deepEqual(databaseConnection("postgres://localhost/catalog?ssl=true").ssl, { rejectUnauthorized: true });
});

test("managed PostgreSQL authenticates the server even with legacy URL flags", () => {
  for (const suffix of ["", "?sslmode=disable", "?sslmode=no-verify", "?ssl=0"]) {
    const config = databaseConnection("postgres://db.ondigitalocean.com/catalog" + suffix, "line1\\nline2");
    assert.equal(config.connectionString, undefined);
    assert.deepEqual(config.ssl, { rejectUnauthorized: true, ca: "line1\nline2" });
  }
});

test("query host overrides cannot borrow a local TLS exemption", () => {
  const config = databaseConnection("postgres://localhost/catalog?host=db.example.org&ssl=0");
  assert.equal(config.host, "db.example.org");
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
});
