/**
 * Quiet in-grid product video autoplay (TikTok Shop style).
 * Always muted; only one product video plays at a time in the feed.
 */

export const GRID_VIDEO_MAX_CONCURRENT = 1;
export const GRID_VIDEO_VISIBILITY_THRESHOLD = 0.6;

// Each play request owns a distinct claim; an older promise cannot release a newer one.
const playing = new Map<HTMLVideoElement, symbol>();

export function isGridVideoAutoplayEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem("fm_video_autoplay") === "0") return false;
    if (localStorage.getItem("fm_data_saver") === "1") return false;
  } catch {
    /* ignore */
  }
  if (typeof document !== "undefined" && document.documentElement?.dataset?.reducedMotion === "1") {
    return false;
  }
  if (typeof matchMedia === "function") {
    try {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    } catch {
      /* ignore */
    }
  }
  return true;
}

function silence(el: HTMLVideoElement): void {
  try {
    el.pause();
  } catch {
    /* ignore */
  }
  try {
    el.muted = true;
  } catch {
    /* ignore */
  }
  playing.delete(el);
}

/** Pause other players when a new one starts (single concurrent). */
function enforceCap(except: HTMLVideoElement): void {
  if (playing.size < GRID_VIDEO_MAX_CONCURRENT) return;
  for (const el of Array.from(playing.keys())) {
    if (el === except) continue;
    silence(el);
    if (playing.size < GRID_VIDEO_MAX_CONCURRENT) break;
  }
}

/**
 * Request loop playback for a visible grid tile.
 * Autoplay starts muted (browser policy + product requirement). Pass
 * `preserveMuteState` after an explicit shopper unmute so we do not stomp it.
 */
export function requestGridVideoPlay(
  el: HTMLVideoElement | null | undefined,
  opts?: { preserveMuteState?: boolean },
): Promise<void> {
  if (!el) return Promise.resolve();
  if (!isGridVideoAutoplayEnabled()) {
    silence(el);
    return Promise.resolve();
  }
  if (typeof document !== "undefined" && document.hidden) {
    silence(el);
    return Promise.resolve();
  }
  if (!opts?.preserveMuteState) {
    el.muted = true;
  }
  el.playsInline = true;
  enforceCap(el);
  const claim = Symbol("grid-video-play");
  playing.set(el, claim);
  const onFailure = () => {
    if (playing.get(el) === claim) silence(el);
  };
  const onSuccess = () => {
    // The browser may settle a play request after a tile was released.
    if (!playing.has(el) || !isGridVideoAutoplayEnabled() ||
        (typeof document !== "undefined" && document.hidden)) {
      silence(el);
    }
  };
  try {
    const result = el.play();
    if (result && typeof (result as Promise<void>).then === "function") {
      return (result as Promise<void>).then(onSuccess, onFailure);
    }
    onSuccess();
    return Promise.resolve();
  } catch {
    onFailure();
    return Promise.resolve();
  }
}

export function releaseGridVideo(el: HTMLVideoElement | null | undefined): void {
  if (!el) return;
  silence(el);
}

/** Test helper — clear singleton state between cases. */
export function resetGridVideoAutoplayForTests(): void {
  for (const el of Array.from(playing.keys())) {
    silence(el);
  }
  playing.clear();
}

export function getGridVideoPlayingCountForTests(): number {
  return playing.size;
}
