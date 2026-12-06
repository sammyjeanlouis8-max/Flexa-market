/**
 * Resolve Android top padding for translucent status-bar chrome.
 *
 * React Native's `StatusBar.currentHeight` is already in density-independent
 * pixels (dp). Dividing by PixelRatio (the previous AppHeader bug) under-padded
 * the toolbar so brand/icons drew under the system status bar.
 *
 * Prefer `useSafeAreaInsets().top` (cutouts / notches). Fall back to
 * `StatusBar.currentHeight`. Always keep a small floor so OEM zero-inset races
 * do not paint under the status bar.
 */
export const ANDROID_STATUS_BAR_FLOOR_DP = 24;

export function resolveAndroidHeaderTopInset(
  safeAreaTopDp: number,
  statusBarCurrentHeightDp: number | null | undefined,
): number {
  const statusDp =
    typeof statusBarCurrentHeightDp === "number" && statusBarCurrentHeightDp > 0
      ? statusBarCurrentHeightDp
      : 0;
  const safe = Number.isFinite(safeAreaTopDp) && safeAreaTopDp > 0 ? safeAreaTopDp : 0;
  return Math.max(safe, statusDp, ANDROID_STATUS_BAR_FLOOR_DP);
}
