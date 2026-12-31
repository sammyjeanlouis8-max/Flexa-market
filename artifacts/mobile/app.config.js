// Expo evaluates this after app.json, before registering native plugins.
// FlexaMusicLiveActivity is currently the only extension in targets/.
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_BOOST_QA === "1") {
    if (process.env.EXPO_PUBLIC_DOMAIN !== "flexa-boost-qa-948-1230-8ml4x.ondigitalocean.app" || process.env.EXPO_PUBLIC_WEB_ORIGIN !== "https://flexa-boost-qa-948-1230-8ml4x.ondigitalocean.app") throw Error("Refusing non-isolated Boost QA build");
    config = {...config, name:"Flexa Market Boost QA", updates:{...config.updates, enabled:false}};
    process.env.FLEXA_MUSIC_NATIVE = "false";
  }
  if (String(process.env.FLEXA_MUSIC_NATIVE).toLowerCase() === "true") return config;
  const infoPlist = { ...config.ios?.infoPlist };
  delete infoPlist.NSSupportsLiveActivities;
  delete infoPlist.NSSupportsLiveActivitiesFrequentUpdates;
  if (Array.isArray(infoPlist.UIBackgroundModes)) {
    infoPlist.UIBackgroundModes = infoPlist.UIBackgroundModes.filter(mode => mode !== "audio");
  }
  return {
    ...config,
    ios: { ...config.ios, infoPlist },
    plugins: config.plugins?.filter(plugin =>
      (Array.isArray(plugin) ? plugin[0] : plugin) !== "@bacons/apple-targets"
    ),
  };
};
