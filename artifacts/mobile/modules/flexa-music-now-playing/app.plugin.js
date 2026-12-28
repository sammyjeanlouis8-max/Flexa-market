const { withAndroidManifest, withInfoPlist, AndroidConfig } = require("expo/config-plugins");

/**
 * Declares Android mediaPlayback FGS + ensures iOS Live Activities plist flags.
 * Requires a new native binary (fingerprint / EAS build) after merge.
 * Dynamic Island UI lives in targets/FlexaMusicLiveActivity (@bacons/apple-targets).
 */
module.exports = function withFlexaMusicNowPlaying(config) {
  config = withInfoPlist(config, (configured) => {
    configured.modResults.NSSupportsLiveActivities = true;
    configured.modResults.NSSupportsLiveActivitiesFrequentUpdates = true;
    return configured;
  });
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
    const existing = services.find((s) => s.$?.["android:name"] === serviceName);
    const browserFilters = [
      {
        action: [{ $: { "android:name": "android.media.browse.MediaBrowserService" } }],
      },
      {
        action: [{ $: { "android:name": "android.intent.action.MEDIA_BUTTON" } }],
      },
    ];
    if (!existing) {
      services.push({
        $: {
          "android:name": serviceName,
          // exported=true so car / Android Auto MediaBrowser clients can connect
          "android:exported": "true",
          "android:foregroundServiceType": "mediaPlayback",
        },
        "intent-filter": browserFilters,
      });
      application.service = services;
    } else {
      existing.$["android:exported"] = "true";
      existing.$["android:foregroundServiceType"] = "mediaPlayback";
      existing["intent-filter"] = browserFilters;
    }

    // Bluetooth / wired headset media keys → MediaSessionCompat.
    const receivers = application.receiver || [];
    const mbrName = "androidx.media.session.MediaButtonReceiver";
    if (!receivers.some((r) => r.$?.["android:name"] === mbrName)) {
      receivers.push({
        $: {
          "android:name": mbrName,
          "android:exported": "true",
        },
        "intent-filter": [
          {
            action: [{ $: { "android:name": "android.intent.action.MEDIA_BUTTON" } }],
          },
        ],
      });
      application.receiver = receivers;
    }
    return configured;
  });
};
