/**
 * Quiet in-grid product video autoplay (TikTok Shop style).
 * Muted only; caps concurrent players so a 3-column feed stays smooth.
 */

export const GRID_VIDEO_MAX_CONCURRENT = 3;
export const GRID_VIDEO_VISIBILITY_THRESHOLD = 0.35;

const playing = new Set<HTMLVideoElement>();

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

/** Pause oldest players when the concurrent cap is exceeded. */
function enforceCap(except: HTMLVideoElement): void {
  if (playing.size < GRID_VIDEO_MAX_CONCURRENT) return;
  for (const el of Array.from(playing)) {
    if (el === except) continue;
    silence(el);
    if (playing.size < GRID_VIDEO_MAX_CONCURRENT) break;
  }
}

/** Request muted loop playback for a visible grid tile. */
export function requestGridVideoPlay(el: HTMLVideoElement | null | undefined): Promise<void> {
  if (!el || !isGridVideoAutoplayEnabled()) return Promise.resolve();
  if (typeof document !== "undefined" && document.hidden) {
    silence(el);
    return Promise.resolve();
  }
  el.muted = true;
  el.playsInline = true;
  enforceCap(el);
  playing.add(el);
  try {
    const result = el.play();
    if (result && typeof (result as Promise<void>).then === "function") {
      return (result as Promise<void>).catch(() => {
        playing.delete(el);
      });
    }
    return Promise.resolve();
  } catch {
    playing.delete(el);
    return Promise.resolve();
  }
}

export function releaseGridVideo(el: HTMLVideoElement | null | undefined): void {
  if (!el) return;
  silence(el);
}

/** Test helper — clear singleton state between cases. */
export function resetGridVideoAutoplayForTests(): void {
  for (const el of Array.from(playing)) {
    silence(el);
  }
  playing.clear();
}

export function getGridVideoPlayingCountForTests(): number {
  return playing.size;
}
