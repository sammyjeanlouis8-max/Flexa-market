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

  it("keeps the legacy migration path read-only apart from cleanup", () => {
    assert.match(store, /AsyncStorage\.removeItem\(key\)/);
    assert.doesNotMatch(store, /AsyncStorage\.setItem\(key,\s*(value|token)\)/);
  });

  it("declares expo-secure-store as a dependency", () => {
    const pkg = JSON.parse(read("package.json"));
    assert.ok(pkg.dependencies["expo-secure-store"]);
  });
});

// Exercise the actual adapter with isolated native modules. Re-loading only the
// module simulates a cold start without clearing either backing store.
const { runInNewContext } = require("node:vm");
const ts = require("typescript");
const compiled = ts.transpileModule(read("lib/secureToken.ts"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function device() {
  const plain = new Map();
  const secure = new Map();
  const writes = [];
  const asyncStorage = {
    async getItem(k) { return plain.get(k) ?? null; },
    async setItem(k, v) { writes.push(v); plain.set(k, v); },
    async removeItem(k) { plain.delete(k); },
  };
  const native = {
    async getItemAsync(k) { return secure.get(k) ?? null; },
    async setItemAsync(k, v) { secure.set(k, v); },
    async deleteItemAsync(k) { secure.delete(k); },
  };
  function start(available = true) {
    const exports = {};
    runInNewContext(compiled, {
      exports,
      require(name) {
        if (name === "@react-native-async-storage/async-storage") return { default: asyncStorage };
        if (name === "expo-secure-store" && available) return native;
        throw new Error("Native module unavailable");
      },
    });
    return exports;
  }
  return { start, plain, secure, native, asyncStorage, writes };
}

const key = "flexamarket_token";
const fail = async () => { throw new Error("simulated storage error"); };

describe("session recovery across app restarts", () => {
  it("migrates a legacy token once and signs out normally", async () => {
    const d = device();
    d.plain.set(key, "old");
    assert.equal(await d.start().getStoredToken(key), "old");
    assert.equal(d.plain.has(key), false);
    assert.equal(d.secure.get(key), "old");
    assert.equal(await d.start().getStoredToken(key), "old");
    await d.start().clearStoredToken(key);
    assert.equal(d.secure.size, 0);
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("does not resurrect a credential when native deletion fails", async () => {
    const d = device();
    await d.start().setStoredToken(key, "old");
    d.native.deleteItemAsync = fail;
    await d.start().clearStoredToken(key);
    assert.equal(d.secure.get(key), "old");
    assert.equal(await d.start().getStoredToken(key), null);
    await d.start().setStoredToken(key, "new");
    assert.equal(await d.start().getStoredToken(key), "new");
  });

  it("never writes plaintext or restores account A when switching to B fails", async () => {
    const d = device();
    await d.start().setStoredToken(key, "account-A");
    d.native.setItemAsync = d.native.deleteItemAsync = fail;
    await d.start().setStoredToken(key, "account-B");
    assert.equal(d.writes.some(v => v.startsWith("account-")), false);
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("keeps the active session memory-only if native storage is unavailable", async () => {
    const d = device();
    await d.start().setStoredToken(key, "old");
    await d.start(false).setStoredToken(key, "new");
    assert.equal(d.writes.includes("new"), false);
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("does not fall back to a stale legacy value on a secure read error", async () => {
    const d = device();
    await d.start().setStoredToken(key, "new");
    d.plain.set(key, "stale");
    d.native.getItemAsync = fail;
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("does not re-import an old JWT after failed legacy cleanup", async () => {
    const d = device();
    d.plain.set(key, "stale");
    d.asyncStorage.removeItem = fail;
    await d.start().setStoredToken(key, "current");
    await d.start().clearStoredToken(key);
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("disables restoration when only removal of AsyncStorage entries works", async () => {
    const d = device();
    await d.start().setStoredToken(key, "old");
    d.asyncStorage.setItem = d.native.deleteItemAsync = fail;
    await d.start().clearStoredToken(key);
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("reports failure if both stores are unwritable and recovers on retry", async () => {
    const d = device();
    const session = d.start();
    await session.setStoredToken(key, "old");
    d.asyncStorage.setItem = d.asyncStorage.removeItem = fail;
    d.native.deleteItemAsync = fail;
    await assert.rejects(session.clearStoredToken(key), /storage error/);
    d.asyncStorage.removeItem = async k => d.plain.delete(k);
    d.native.deleteItemAsync = async k => d.secure.delete(k);
    await session.clearStoredToken(key);
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("does not restore an orphaned keychain entry after a reinstall", async () => {
    const d = device();
    await d.start().setStoredToken(key, "orphan");
    d.plain.clear();
    assert.equal(await d.start().getStoredToken(key), null);
  });

  it("orders a pending migration before a concurrent logout", async () => {
    const d = device();
    d.plain.set(key, "legacy");
    const session = d.start();
    await Promise.all([session.getStoredToken(key), session.clearStoredToken(key)]);
    assert.equal(await d.start().getStoredToken(key), null);
  });
});
