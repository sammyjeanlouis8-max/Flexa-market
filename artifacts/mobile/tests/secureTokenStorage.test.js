const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const mobile = path.resolve(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(mobile, p), "utf8");

describe("session token storage", () => {
  const auth = read("context/AuthContext.tsx");
  const store = read("lib/secureToken.ts");

  it("AuthContext never writes the JWT to AsyncStorage directly", () => {
    assert.doesNotMatch(auth, /AsyncStorage\.(setItem|getItem|multiGet)\([^)]*TOKEN_KEY/);
    assert.doesNotMatch(auth, /multiRemove\(\[TOKEN_KEY/);
    assert.match(auth, /setStoredToken\(TOKEN_KEY/);
    assert.match(auth, /getStoredToken\(TOKEN_KEY/);
    assert.match(auth, /clearStoredToken\(TOKEN_KEY/);
  });

  it("loads expo-secure-store lazily so older binaries cannot crash on import", () => {
    assert.match(store, /require\("expo-secure-store"\)/);
    assert.doesNotMatch(store, /^import .* from "expo-secure-store"/m);
  });

  it("migrates legacy AsyncStorage tokens and falls back when keychain fails", () => {
    assert.match(store, /AsyncStorage\.removeItem\(key\)/);
    assert.match(store, /legacy/);
  });

  it("declares expo-secure-store as a dependency", () => {
    const pkg = JSON.parse(read("package.json"));
    assert.ok(pkg.dependencies["expo-secure-store"]);
  });
});
