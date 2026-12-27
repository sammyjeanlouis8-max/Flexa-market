import assert from "node:assert/strict";
import { test } from "node:test";
import { requireTrustedUploadPath as web } from "../../../lib/object-storage-web/src/trusted-upload-path.ts";
import { requireTrustedUploadPath as native } from "../../mobile/lib/trustedUploadPath.ts";
for (const [platform, validate] of [["web", web], ["native", native]] as const) {
  test(`${platform}: accepts server-issued relative signed upload route`, () => {
    const path = "/api/storage/uploads/put-proxy/Ab-cd_ef.123-xy_z";
    assert.equal(validate(path), path);
  });
  test(`${platform}: rejects untrusted upload destinations before exposing bearer token`, () => {
    const routes = [
      "https://third-party.example/api/storage/uploads/put-proxy/abc.def",
      "//third-party.example/api/storage/uploads/put-proxy/abc.def",
      "https://flexamarket.com@third-party.example/api/storage/uploads/put-proxy/abc.def",
      "/api/storage/uploads/put-proxy/abc.def?redirect=external",
      "/api/storage/uploads/put-proxy/../other",
      "/api/storage/uploads/put-proxy/abc%2fdef.sig",
      "/api/storage/uploads/image-fallback",
      null,
    ];
    for (const r of routes) assert.throws(() => validate(r), /Invalid storage upload destination/);
  });
}
