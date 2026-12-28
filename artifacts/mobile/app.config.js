// Expo evaluates this after app.json, before registering native plugins.
// FlexaMusicLiveActivity is currently the only extension in targets/.
module.exports = ({ config }) => {
  if (process.env.EXPO_PUBLIC_DEVICE_QA === "1") {
    const domain = process.env.EXPO_PUBLIC_DOMAIN || "";
    if (!/^flexa-device-qa-[a-z0-9-]+\.ondigitalocean\.app$/.test(domain)) {
      throw new Error("Missing isolated QA hostname; never build against production");
    }
    config = {...config, name:"Flexa Market QA", updates:{...config.updates, enabled:false}};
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
