"use strict";

/**
 * Keep Android builds green when google-services.json is not checked in yet.
 * If the Firebase configuration is missing, strip the path so
 * prebuild/EAS do not fail looking for a file that is not ready.
 */
const fs = require("fs");
const path = require("path");

function resolveGoogleServicesPath(config, projectRoot) {
  const configured = config.android?.googleServicesFile;
  if (!configured) return null;
  if (path.isAbsolute(configured)) return configured;
  return path.resolve(projectRoot, configured);
}

// The old Firebase client was registered to com.flexa.market. Only migrate
// that precise client in the generated Android project. Do not change the
// source configuration, alternate projects, or newly provisioned clients.
function alignAndroidClient(data, packageName) {
  if (packageName !== "com.flexamarket.app" || data.project_info?.project_id !== "flexa-market-8873a") return false;
  const client = data.client?.find(entry => entry.client_info?.android_client_info?.package_name === packageName);
  if (!client) throw new Error("Missing Firebase client for " + packageName);
  if (client.client_info.mobilesdk_app_id !== "1:349131066560:android:40f15b3849702253b3b125") return false;
  client.client_info.mobilesdk_app_id = "1:349131066560:android:1e6c62287e11387fb3b125";
  return true;
}

module.exports = function withOptionalGoogleServices(config) {
  const projectRoot = path.resolve(__dirname, "..");
  const filePath = resolveGoogleServicesPath(config, projectRoot);
  if (filePath && fs.existsSync(filePath)) {
    const { withFinalizedMod } = require("expo/config-plugins");
    return withFinalizedMod(config, ["android", async result => {
      const target = path.join(result.modRequest.platformProjectRoot, "app", "google-services.json");
      const data = JSON.parse(await fs.promises.readFile(target, "utf8"));
      if (alignAndroidClient(data, result.android?.package)) {
        await fs.promises.writeFile(target, JSON.stringify(data, null, 2) + "\n");
      }
      return result;
    }]);
  }

  if (config.android?.googleServicesFile) {
    // Clone shallowly so Expo config plugins do not mutate frozen objects.
    config = {
      ...config,
      android: {
        ...config.android,
      },
    };
    delete config.android.googleServicesFile;
  }

  return config;
};
module.exports.alignAndroidClient = alignAndroidClient;
