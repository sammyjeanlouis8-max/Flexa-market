/** @type {import('expo/fingerprint').Config} */
// Skip store version fields so remote autoIncrement (eas.json appVersionSource=remote)
// cannot diverge the local EAS CLI fingerprint from the builder fingerprint and fail
// CONFIGURE_EXPO_UPDATES. Native capability still fingerprints via plugins/native dirs.
const config = {
  sourceSkips: [
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'PackageJsonAndroidAndIosScriptsIfNotContainRun',
  ],
};

module.exports = config;
