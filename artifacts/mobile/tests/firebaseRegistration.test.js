const test = require("node:test");
const assert = require("node:assert/strict");
const { expo } = require("../app.json");
const { alignAndroidClient } = require("../plugins/withOptionalGoogleServices.js");

function fixture() {
  return {
    project_info: { project_id: "flexa-market-8873a" },
    client: [{ client_info: {
      android_client_info: { package_name: "com.flexamarket.app" },
      mobilesdk_app_id: "1:349131066560:android:40f15b3849702253b3b125",
    } }],
  };
}

test("Generated client uses the Firebase registration of the current package", () => {
  const data = fixture();
  assert.equal(alignAndroidClient(data, expo.android.package), true);
  assert.equal(data.client[0].client_info.mobilesdk_app_id, "1:349131066560:android:1e6c62287e11387fb3b125");
  assert.equal(alignAndroidClient(data, expo.android.package), false);
  assert.equal(expo.ios.bundleIdentifier, "com.flexamarket.mobile");
});

test("Other packages, projects and replacement clients stay untouched", () => {
  const data = fixture();
  assert.equal(alignAndroidClient(data, "com.flexa.market"), false);
  data.project_info.project_id = "alternate";
  assert.equal(alignAndroidClient(data, expo.android.package), false);
  data.project_info.project_id = "flexa-market-8873a";
  data.client[0].client_info.mobilesdk_app_id = "replacement";
  assert.equal(alignAndroidClient(data, expo.android.package), false);
  assert.equal(data.client[0].client_info.mobilesdk_app_id, "replacement");
});
