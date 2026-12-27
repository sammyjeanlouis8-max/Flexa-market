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

/** Bottom padding that keeps an Android chat composer above the keyboard.
 * On Android 11+, React Native sets keyboard screenY to the visible bottom
 * whenever the window is not in adjustNothing. Edge-to-edge phones often do
 * not shrink, so that screenY matches the frame bottom and the overlap reads
 * as zero. Use the keyboard height the frame did not already lose, and add
 * the navigation inset when the frame still extends under the system bar.
 * React Native keyboard height excludes that navigation bar. */
export function androidChatKeyboardPad(opts: {
  keyboardHeight: number;
  restingHeight: number;
  currentHeight: number;
  frameBottom: number;
  keyboardScreenY: number;
  bottomInset: number;
  screenHeight: number;
}): number {
  const keyboardHeight = Number.isFinite(opts.keyboardHeight) ? opts.keyboardHeight : 0;
  if (keyboardHeight <= 0) return 0;

  const restingHeight = Number.isFinite(opts.restingHeight) ? opts.restingHeight : 0;
  const currentHeight = Number.isFinite(opts.currentHeight) ? opts.currentHeight : 0;
  const shrink =
    restingHeight > 0 && currentHeight > 0 ? Math.max(0, restingHeight - currentHeight) : 0;
  const uncovered = Math.max(0, keyboardHeight - shrink);
  const overlap = chatKeyboardInset(opts.frameBottom, {
    screenY: opts.keyboardScreenY,
    height: keyboardHeight,
  });

  // A frame that did not shrink is still covered, even when screenY says otherwise.
  const frameStayedPut = shrink < keyboardHeight * 0.25;
  let pad = Math.max(overlap, uncovered);
  if (frameStayedPut) pad = Math.max(pad, keyboardHeight);

  const bottomInset = Math.max(0, Number.isFinite(opts.bottomInset) ? opts.bottomInset : 0);
  const screenHeight = Number.isFinite(opts.screenHeight) ? opts.screenHeight : 0;
  const drawsUnderSystemBar =
    bottomInset > 0 &&
    screenHeight > 0 &&
    Number.isFinite(opts.frameBottom) &&
    opts.frameBottom >= screenHeight - 4;
  if (drawsUnderSystemBar && frameStayedPut) pad += bottomInset;

  return Math.round(pad);
}

/** Keyboard height in dp. Some Android builds report the keyboard as visible
 * with height 0. Fall back to the gap between the screen bottom and screenY. */
export function resolveAndroidKeyboardHeight(
  metrics: { height?: number; screenY?: number } | null | undefined,
  screenHeight: number,
): number {
  const height = Number(metrics?.height);
  if (Number.isFinite(height) && height > 0) return height;
  const screenY = Number(metrics?.screenY);
  if (Number.isFinite(screenY) && screenY > 0 && Number.isFinite(screenHeight) && screenHeight > screenY + 40) {
    return screenHeight - screenY;
  }
  return 0;
}

/** Lift the chat by the keyboard unless the window itself already shrank.
 * Frame measurements can report a shorter height while the chat is still drawn
 * full screen, which previously dropped the padding back to zero. */
export function androidKeyboardLift(opts: {
  keyboardOpen: boolean;
  keyboardHeight: number;
  restingWindowHeight: number;
  currentWindowHeight: number;
  bottomInset: number;
  frameBottom?: number;
  keyboardScreenY?: number;
}): number {
  if (!opts.keyboardOpen) return 0;
  const keyboardHeight = Number.isFinite(opts.keyboardHeight) ? opts.keyboardHeight : 0;
  if (keyboardHeight <= 0) return 0;
  const resting = Number.isFinite(opts.restingWindowHeight) ? opts.restingWindowHeight : 0;
  const current = Number.isFinite(opts.currentWindowHeight) ? opts.currentWindowHeight : 0;
  const shrink = resting > 0 && current > 0 ? Math.max(0, resting - current) : 0;
  const uncovered = Math.max(0, keyboardHeight - shrink);
  // A device can report a resized window even while the native React view
  // still extends under the IME (notably edge-to-edge Samsung layouts).
  const measuredOverlap = Number.isFinite(opts.frameBottom) && Number.isFinite(opts.keyboardScreenY)
    ? chatKeyboardInset(opts.frameBottom!, { screenY: opts.keyboardScreenY!, height: keyboardHeight })
    : 0;
  const needed = Math.max(uncovered, measuredOverlap);
  if (needed === 0) return 0;
  // The resized native viewport already accounts for its bottom inset.
  const inset = shrink === 0 ? Math.max(0, opts.bottomInset || 0) : 0;
  return Math.round(needed + inset);
}
