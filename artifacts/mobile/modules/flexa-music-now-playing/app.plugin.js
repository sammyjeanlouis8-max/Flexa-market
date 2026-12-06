const { withAndroidManifest, AndroidConfig } = require("expo/config-plugins");

/**
 * Declares Android 14+ media playback FGS permission + merges mediaPlayback
 * into the host application for Lock Screen / MediaSession notifications.
 * Requires a new native binary (fingerprint / EAS build) after merge.
 */
module.exports = function withFlexaMusicNowPlaying(config) {
  return withAndroidManifest(config, (configured) => {
    const manifest = configured.modResults.manifest;
    const permissions = manifest["uses-permission"] || [];
    const required = [
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.WAKE_LOCK",
    ];
    for (const name of required) {
      if (!permissions.some((permission) => permission.$?.["android:name"] === name)) {
        permissions.push({ $: { "android:name": name } });
      }
    }
    manifest["uses-permission"] = permissions;

    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(configured.modResults);
    const services = application.service || [];
    const serviceName = "expo.modules.flexamusicnowplaying.FlexaMusicPlaybackService";
    if (!services.some((s) => s.$?.["android:name"] === serviceName)) {
      services.push({
        $: {
          "android:name": serviceName,
          "android:exported": "false",
          "android:foregroundServiceType": "mediaPlayback",
        },
      });
      application.service = services;
    }
    return configured;
  });
};
