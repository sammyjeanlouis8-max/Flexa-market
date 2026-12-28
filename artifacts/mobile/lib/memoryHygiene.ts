/**
 * Google Play 2027 memory hygiene helpers.
 * Releases bitmap / decode caches when the UI is not foregrounded so Android
 * vitals P90 Anonymous RSS + bitmap memory stay within Play thresholds.
 *
 * Official measurement: daily P90 in Play Console Android vitals (rolling 7 days).
 * Bitmap thresholds (apps): background/user-perceived services 200 MB; cached 400 MB.
 * Foreground bitmap is N/A. Anonymous RSS+Swap limits are RAM-tier specific.
 */
import { AppState, type AppStateStatus, Platform } from "react-native";
import { Image } from "expo-image";

let started = false;
let lastState: AppStateStatus = AppState.currentState;

export function clearBitmapMemoryCaches(reason: string = "manual"): void {
  try {
    Image.clearMemoryCache();
  } catch {
    /* expo-image may be unavailable in rare test shells */
  }
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.log(`[memoryHygiene] clearMemoryCache (${reason})`);
  }
}

/**
 * Install once at app root. On background/inactive, drop in-memory image bitmaps.
 * Disk cache is retained so returning to the app does not re-download every tile.
 */
export function startMemoryHygiene(): () => void {
  if (started) return () => undefined;
  started = true;
  lastState = AppState.currentState;

  const onChange = (next: AppStateStatus) => {
    const leavingForeground = lastState === "active" && next !== "active";
    lastState = next;
    if (!leavingForeground) return;
    // Give navigation transitions a beat, then purge decode caches.
    const delay = Platform.OS === "android" ? 250 : 100;
    setTimeout(() => clearBitmapMemoryCaches(`appstate:${next}`), delay);
  };

  const sub = AppState.addEventListener("change", onChange);
  return () => {
    sub.remove();
    started = false;
  };
}
