/**
 * Link Flexa Music native now-playing / media-playback only when explicitly enabled.
 * Music is feature-flagged off in production; keeping the native module always linked
 * inflates DEX and pulls media-session / foreground-service dependencies.
 *
 * Set FLEXA_MUSIC_NATIVE=true for builds that must ship music native code.
 */
const { withAndroidManifest, AndroidConfig } = require("expo/config-plugins");

const MEDIA_PLAYBACK = "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK";

function stripMediaPlaybackPermission(config) {
  return withAndroidManifest(config, (configured) => {
    const manifest = configured.modResults;
    AndroidConfig.Permissions.removePermissions(manifest, [MEDIA_PLAYBACK]);
    // Autolinked libraries contribute entries after Expo writes the app manifest.
    const root = manifest.manifest;
    root.$["xmlns:tools"] = "http://schemas.android.com/tools";
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
    function remove(nodes, name) {
      return [...(nodes ?? []).filter(node => node.$["android:name"] !== name),
        { $: { "android:name": name, "tools:node": "remove" } }];
    }
    root["uses-permission"] = remove(root["uses-permission"], MEDIA_PLAYBACK);
    app.service = remove(app.service, "expo.modules.flexamusicnowplaying.FlexaMusicPlaybackService");
    app.receiver = remove(app.receiver, "androidx.media.session.MediaButtonReceiver");
    return configured;
  });
}

module.exports = function withConditionalMusicNative(config) {
  const enabled = String(process.env.FLEXA_MUSIC_NATIVE || "").toLowerCase() === "true";
  if (!enabled) {
    return stripMediaPlaybackPermission(config);
  }
  // eslint-disable-next-line global-require
  const withMusic = require("../modules/flexa-music-now-playing/app.plugin.js");
  return withMusic(config);
};
