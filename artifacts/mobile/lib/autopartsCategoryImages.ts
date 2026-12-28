/**
 * Local Autoparts category tile images — unique professional assets per slug.
 * Paths mirror marketplace /images/autoparts/categories/{slug}.jpg
 */
import type { ImageSourcePropType } from "react-native";

const LOCAL: Record<string, ImageSourcePropType> = {
  braking: require("../assets/autoparts/categories/braking.jpg"),
  suspension: require("../assets/autoparts/categories/suspension.jpg"),
  batteries: require("../assets/autoparts/categories/batteries.jpg"),
  lubricants: require("../assets/autoparts/categories/lubricants.jpg"),
  lighting: require("../assets/autoparts/categories/lighting.jpg"),
  tires: require("../assets/autoparts/categories/tires.jpg"),
  engine: require("../assets/autoparts/categories/engine.jpg"),
  filters: require("../assets/autoparts/categories/filters.jpg"),
  electrical: require("../assets/autoparts/categories/electrical.jpg"),
  body: require("../assets/autoparts/categories/body.jpg"),
  interior: require("../assets/autoparts/categories/interior.jpg"),
  tools: require("../assets/autoparts/categories/tools.jpg"),
  accessories: require("../assets/autoparts/categories/accessories.jpg"),
  cooling: require("../assets/autoparts/categories/cooling.jpg"),
  transmission: require("../assets/autoparts/categories/transmission.jpg"),
  exhaust: require("../assets/autoparts/categories/exhaust.jpg"),
  steering: require("../assets/autoparts/categories/steering.jpg"),
  fuel: require("../assets/autoparts/categories/fuel.jpg"),
  wipers: require("../assets/autoparts/categories/wipers.jpg"),
  other: require("../assets/autoparts/categories/other.jpg"),
};

export function autopartsCategoryImageSource(
  slug: string,
  remoteUrl?: string | null,
): ImageSourcePropType | { uri: string } | null {
  if (LOCAL[slug]) return LOCAL[slug];
  if (remoteUrl) return { uri: remoteUrl };
  return null;
}
