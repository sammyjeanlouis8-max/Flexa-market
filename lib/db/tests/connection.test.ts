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

test("libpq compatibility cannot replace Node's server identity check", () => {
  // The URL parser reads this fixture as text. No socket is opened here.
  const root = encodeURIComponent(new URL(import.meta.url).pathname);
  for (const mode of ["require", "verify-ca", "verify-full"]) {
    const url = "postgres://db.ondigitalocean.com/catalog?uselibpqcompat=true" +
      "&sslmode=" + mode + "&sslrootcert=" + root;
    const { ssl } = databaseConnection(url, "managed\\nCA");
    assert.ok(ssl && typeof ssl === "object");
    assert.equal(ssl.checkServerIdentity, undefined);
    assert.equal(ssl.ca, "managed\nCA");
    assert.equal(ssl.rejectUnauthorized, true);
  }
});

test("IP endpoints must match an IP subject alternative name", () => {
  const { ssl } = databaseConnection("postgres://127.0.0.1/catalog?ssl=true");
  assert.ok(ssl && typeof ssl === "object" && ssl.checkServerIdentity);
  const cert = { subjectaltname: "DNS:localhost" } as import("node:tls").PeerCertificate;
  assert.equal(ssl.checkServerIdentity("localhost", cert)?.name, "Error");
  cert.subjectaltname = "IP Address:127.0.0.1";
  assert.equal(ssl.checkServerIdentity("localhost", cert), undefined);
});
