import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const appSrc = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../App.tsx"),
  "utf8",
);

const aliases: Array<[string, string]> = [
  ["/favorites", "/saved"],
  ["/privacy", "/privacy-policy"],
  ["/legal/privacy", "/privacy-policy"],
  ["/legal/terms", "/terms"],
  ["/legal/community-guidelines", "/community-guidelines"],
  ["/analytics", "/settings/analytics"],
  ["/addresses", "/settings/addresses"],
  ["/notifications", "/settings/notifications"],
  ["/driver-apply", "/delivery/apply"],
  ["/website", "/"],
];

for (const [from, to] of aliases) {
  test(`redirects ${from} → ${to}`, () => {
    assert.match(appSrc, new RegExp(`path="${from.replace(/\//g, "\\/")}"`));
    assert.ok(appSrc.includes(`setLocation("${to}")`));
  });
}

test("redirects /my-listings to profile or settings", () => {
  assert.match(appSrc, /path="\/my-listings"/);
  assert.ok(appSrc.includes("`/profile/${id}`"));
});
