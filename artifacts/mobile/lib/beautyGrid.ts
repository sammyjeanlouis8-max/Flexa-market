/** BeautyShell has 14pt padding per side and the wrapping grid has a 10pt gap. */
export function beautyGrid(width: number) {
  const columns = width >= 768 ? 4 : width >= 560 ? 3 : 2;
  const tileWidth = Math.max(1, Math.floor((width - 28 - 10 * (columns - 1)) / columns));
  return { columns, tileWidth, tileHeight: Math.round(tileWidth * 0.8) };
}
