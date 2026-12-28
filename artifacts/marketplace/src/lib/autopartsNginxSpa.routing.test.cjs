"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const nginx = fs.readFileSync(
  path.join(__dirname, "../../nginx.seo.conf"),
  "utf8",
);

test("AP-WEB-403: /autoparts/ forces SPA index.html (not directory 403)", () => {
  assert.match(nginx, /location = \/autoparts\/ \{\s*try_files \/index\.html =404;/);
  // A ^~ prefix here would bypass the product SEO regex.
  assert.match(nginx, /location \/autoparts\/ \{\s*try_files \$uri \/index\.html;/);
  assert.ok(nginx.includes("location ~ ^/autoparts/product/"));
});

test("AP-WEB-403: static category/hero assets stay file-only", () => {
  assert.match(nginx, /location = \/autoparts\/categories\/ \{/);
  assert.match(nginx, /return 301 \/autoparts\/categories;/);
  assert.match(nginx, /location \^~ \/autoparts\/categories\//);
  assert.match(nginx, /location \^~ \/autoparts\/hero\//);
  assert.match(nginx, /try_files \$uri =404;/);
});

test("restaurant SPA pattern remains intact", () => {
  assert.match(nginx, /location = \/restaurant\/ \{/);
  assert.match(nginx, /location \/restaurant\/ \{\s*try_files \$uri \/index\.html;/);
  assert.ok(nginx.includes("location ~ ^/restaurant/"));
});
