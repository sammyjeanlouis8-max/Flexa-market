import { Dimensions } from "react-native";

/** Home product grid metrics from real container width (Alibaba density). */
export function getGridMetrics(containerWidth: number) {
  const measured = Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : 390;
  const screenWidth = Dimensions.get("screen").width || measured;
  // Android window width can report under the 340px CSS breakpoint on phones
  // that should keep the 3-column home grid. Use the larger stable width.
  const decisionWidth = Math.max(measured, screenWidth);
  const columns =
    measured >= 1440 ? 8 :
    measured >= 1200 ? 6 :
    measured >= 768 ? 5 :
    decisionWidth <= 280 ? 2 :
    3;
  const gap = columns >= 5 ? 8 : 3;
  const padding = columns >= 5 ? 6 : 3;
  const cardWidth =
    Math.floor(((measured - padding * 2 - gap * (columns - 1)) / columns) * 100) / 100;

  return {
    columns,
    gap,
    padding,
    cardWidth,
  };
}
