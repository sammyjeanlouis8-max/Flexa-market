/** React Native reports the IME top in screen coordinates, in dp.
 * A resized window already ends at that edge. Only pad the part still covered. */
export function chatKeyboardInset(
  windowBottom: number,
  keyboard: { screenY: number; height: number } | undefined,
): number {
  if (!keyboard || !Number.isFinite(keyboard.height) || keyboard.height <= 0) return 0;
  if (!Number.isFinite(windowBottom) || windowBottom <= 0 ||
      !Number.isFinite(keyboard.screenY) || keyboard.screenY <= 0) return keyboard.height;
  return Math.min(keyboard.height, Math.max(0, windowBottom - keyboard.screenY));
}

// Some Android keyboards report screenY in a different coordinate space
// from measureInWindow. Subtract the resize already applied by Android
// from the IME height, using the same frame before and after focus.
export function remainingImeHeight(
  restingHeight: number,
  currentHeight: number,
  imeHeight: number,
): number {
  if (!(restingHeight > 0 && currentHeight > 0 && imeHeight > 0)) return 0;
  return Math.max(0, imeHeight - Math.max(0, restingHeight - currentHeight));
}
