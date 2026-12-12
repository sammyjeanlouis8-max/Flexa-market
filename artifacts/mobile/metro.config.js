const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Preserve Expo's default watch folders and add the workspace root so Metro
// can resolve hoisted workspace dependencies without hiding Expo defaults.
config.watchFolders = [
  ...(config.watchFolders ?? []),
  workspaceRoot,
];

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];

// expo-notifications depends on @ide/backoff, whose tiny runtime imports
// Node's built-in "assert". React Native has no Node standard library, so map
// that one import to a browser-safe assertion function.
const assertShim = path.resolve(projectRoot, "shims/assert.js");
// Keep require.context rooted in this package so Expo Router keys stay
// `./(tabs)/index.tsx` instead of deep pnpm-relative paths (unmatched `/`).
const expoRouterCtxShim = path.resolve(projectRoot, "shims/expo-router-ctx.js");
// Local Expo module lives under modules/ for native autolinking. Resolve the
// JS package name here instead of a file: dependency so expo-doctor does not
// treat modules/ + node_modules/ as duplicate native installs.
const flexaMusicNowPlaying = path.resolve(
  projectRoot,
  "modules/flexa-music-now-playing/src/index.ts",
);
const stripeWebShim = path.resolve(projectRoot, "shims/stripe-react-native.web.js");
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const importer = context.originModulePath || "";
  if (
    moduleName === "assert" &&
    /(?:^|[\\/])@ide[\\/]backoff(?:[\\/]|$)/.test(importer)
  ) {
    return { type: "sourceFile", filePath: assertShim };
  }
  if (
    moduleName === "expo-router/_ctx" ||
    moduleName === "expo-router/_ctx.js" ||
    moduleName === "expo-router/_ctx.android" ||
    moduleName === "expo-router/_ctx.ios" ||
    moduleName === "expo-router/_ctx.android.js" ||
    moduleName === "expo-router/_ctx.ios.js"
  ) {
    return { type: "sourceFile", filePath: expoRouterCtxShim };
  }
  if (moduleName === "flexa-music-now-playing") {
    return { type: "sourceFile", filePath: flexaMusicNowPlaying };
  }
  // Native Stripe SDK cannot bundle on web (codegenNativeComponent).
  if (
    platform === "web" &&
    (moduleName === "@stripe/stripe-react-native" ||
      moduleName.startsWith("@stripe/stripe-react-native/"))
  ) {
    return { type: "sourceFile", filePath: stripeWebShim };
  }
  return context.resolveRequest(context, moduleName, platform);
};

// Belt-and-suspenders: block .local from ever being resolved/bundled.
config.resolver.blockList = [
  /\/\.local\/.*/,
];

module.exports = config;
