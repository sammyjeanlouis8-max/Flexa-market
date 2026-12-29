import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";

const store = resolve("node_modules/.pnpm");
const versions = [
  ["@expo+plist@0.0.18", "@expo/plist", "0.8.15"],
  ["@expo+plist@0.4.9", "@expo/plist", "0.8.15"],
  ["plist@3.1.1", "plist", "0.9.12"],
];

for (const [prefix, name, expected] of versions) {
  test(prefix + " round-trips app plist using patched XML DOM", () => {
    const entries = readdirSync(store).filter(x => x === prefix || x.startsWith(prefix + "_"));
    assert.ok(entries.length, "consumer not installed");
    for (const entry of entries) {
      const modules = join(store, entry, "node_modules");
      const req = createRequire(join(modules, name, "package.json"));
      const pkg = JSON.parse(readFileSync(join(modules, "@xmldom/xmldom/package.json"), "utf8"));
      assert.equal(pkg.version, expected);
      const module = req(name);
      const consumer = name === "@expo/plist" ? module.default : module;
      assert.equal(typeof consumer?.build, "function");
      assert.equal(typeof consumer?.parse, "function");
      const fixture = { CFBundleIdentifier: "com.example.localqa", CFBundleVersion: "147", NSAppTransportSecurity: { NSAllowsArbitraryLoads: false }, UIBackgroundModes: ["remote-notification"] };
      assert.deepEqual(consumer.parse(consumer.build(fixture)), fixture);
    }
  });
}
