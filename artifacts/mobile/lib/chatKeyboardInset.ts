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
