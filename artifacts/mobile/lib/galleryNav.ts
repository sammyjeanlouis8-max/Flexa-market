/**
 * Shared gallery index helpers for product image carousels.
 * One source of truth for clamping / stepping so arrows, swipe, and thumbs stay in sync.
 */

export function clampGalleryIndex(index: number, length: number): number {
  if (!Number.isFinite(length) || length <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(length - 1, Math.trunc(index)));
}

/** Step without wrapping. Returns the same index when already at an edge. */
export function stepGalleryIndex(
  index: number,
  delta: number,
  length: number,
): number {
  return clampGalleryIndex(index + delta, length);
}

export function canStepGallery(
  index: number,
  delta: number,
  length: number,
): boolean {
  if (length <= 1) return false;
  const next = index + delta;
  return next >= 0 && next < length;
}

/** Pixel offset to keep the active thumbnail roughly centered in a horizontal rail. */
export function thumbScrollOffset(
  index: number,
  thumbStride: number,
  viewportWidth: number,
): number {
  if (thumbStride <= 0 || viewportWidth <= 0) return 0;
  return Math.max(0, index * thumbStride - viewportWidth / 2 + thumbStride / 2);
}
