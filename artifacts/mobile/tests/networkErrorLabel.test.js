const test = require("node:test");
const assert = require("node:assert/strict");
const { networkErrorLabel } = require("../lib/i18nLabel.ts");

test("offline messages follow the current language without changing the stored error", () => {
  const original = "Network request failed";
  for (const translated of ["Erè koneksyon", "Erreur de connexion", "Error de conexión", "Connection error"]) {
    const t = key => key === "errConnection" ? translated : key;
    assert.equal(networkErrorLabel(original, t), translated);
    assert.equal(networkErrorLabel("Failed to fetch", t), translated);
  }
  assert.equal(networkErrorLabel(original, key => key), "Connection error");
});

test("network fallback never hides specific errors or creates a new error", () => {
  for (const message of [null, "", "Invalid price", "Listing not found", "Payment pending", "Failed to fetch invoice 7"]) {
    assert.equal(networkErrorLabel(message, () => assert.fail("unexpected translation")), message);
  }
});
