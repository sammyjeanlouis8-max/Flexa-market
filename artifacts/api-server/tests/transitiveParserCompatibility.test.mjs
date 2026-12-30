import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const api = createRequire(new URL("../package.json", import.meta.url));

test("Express query parser preserves typical nested query contracts", () => {
  const qs = createRequire(api.resolve("express"))("qs");
  const input = { filter: { country: "HT", category: ["food", "services"] }, page: "2" };
  assert.deepEqual(qs.parse(qs.stringify(input)), input);
});

test("Storage SDK XML parser preserves bucket-style XML and rejects malformed documents", () => {
  const { XMLParser, XMLValidator } = createRequire(api.resolve("@google-cloud/storage"))("fast-xml-parser");
  const input = "<ListBucketResult><Contents><Key>example.jpg</Key><Size>42</Size></Contents></ListBucketResult>";
  assert.equal(XMLValidator.validate(input), true);
  assert.equal(new XMLParser().parse(input, true).ListBucketResult.Contents.Key, "example.jpg");
  assert.notEqual(XMLValidator.validate("<ListBucketResult>"), true);
});

test("JWT consumer retains normal range checks and sign/verify contracts", () => {
  const jwt = api("jsonwebtoken");
  const semver = createRequire(api.resolve("jsonwebtoken"))("semver");
  assert.equal(semver.satisfies("22.0.0", ">=18"), true);
  assert.equal(semver.satisfies("16.0.0", ">=18"), false);
  const token = jwt.sign({ sub: "local-test" }, "qa-test-key-only", { expiresIn: "5m" });
  assert.equal(jwt.verify(token, "qa-test-key-only").sub, "local-test");
});
