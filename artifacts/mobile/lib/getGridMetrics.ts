/** Home product grid metrics from real container width (Alibaba density). */
export function getGridMetrics(containerWidth: number) {
  const columns = containerWidth <= 340 ? 2 : 3;
  const gap = 3;
  const padding = 3;

  const cardWidth =
    (containerWidth - padding * 2 - gap * (columns - 1)) / columns;

  return {
    columns,
    gap,
    padding,
    cardWidth,
  };
}
