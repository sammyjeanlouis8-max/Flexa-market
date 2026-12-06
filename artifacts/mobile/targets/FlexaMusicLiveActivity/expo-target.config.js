/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: "widget",
  name: "FlexaMusicLiveActivity",
  displayName: "Flexa Music",
  deploymentTarget: "16.2",
  frameworks: ["SwiftUI", "WidgetKit", "ActivityKit"],
  colors: {
    $accent: "#FF7900",
    $widgetBackground: "#0B1220",
  },
};
