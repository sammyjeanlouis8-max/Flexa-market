import { musicEnabled } from "./musicFeature";
import { maybeStartMusicAdBreak } from "@/lib/musicAdBreak";

/**
 * Global singleton music store.
 * Lives outside React so the audio element and playback state survive
 * route changes — music keeps playing when the user navigates away from /music.
 */

export interface MusicTrack {
  id: number;
  title: string;
  artist: string;
  cover_url: string | null;
  audio_url: string | null;
  [key: string]: any;
}

/** Repeat: off → all → one → off */
export type MusicRepeatMode = "off" | "all" | "one";

/** UI presentation — same audio engine for all modes. */
export type MusicUiMode = "full" | "mini" | "floating" | "edge_hidden";
export type MusicEdgeSide = "left" | "right";

interface MusicStoreState {
  track: MusicTrack | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  muted: boolean;
  volume: number;
  queue: MusicTrack[];
  queueIdx: number;
  plTitle: string;
  plCover: string | null;
  plGrad: string | undefined;
  shuffle: boolean;
  repeat: MusicRepeatMode;
  playbackRate: number;
  /** Epoch ms when sleep timer should pause playback; null = inactive */
  sleepUntil: number | null;
  buffering: boolean;
  error: string | null;
  uiMode: MusicUiMode;
  floatX: number;
  floatY: number;
  edgeSide: MusicEdgeSide;
}

// ── Singleton audio element (created once, lives for the app's lifetime) ────
// Appended to document.body so iOS Safari's OS audio system recognises it
// as a page-attached element and allows background / lock-screen playback.
export const gAudio: HTMLAudioElement = typeof window !== "undefined"
  ? (() => {
      const a = new Audio();
      a.preload = "metadata";
       // Do not opt in to CORS. Playback never needs canvas access, and iOS can
       // reject a signed Wasabi redirect when an anonymous CORS request is used.
      // Keep it hidden in the DOM — required for iOS background playback
      a.style.cssText = "position:absolute;width:0;height:0;opacity:0;pointer-events:none;";
      a.setAttribute("playsinline", "");        // iOS: play inline, not fullscreen
      a.setAttribute("webkit-playsinline", ""); // legacy iOS WebView compat
      document.body.appendChild(a);
      return a;
    })()
  : (null as any);

// ── State ────────────────────────────────────────────────────────────────────
const _s: MusicStoreState = {
  track: null, playing: false, currentTime: 0, duration: 0,
  muted: false, volume: 1,
  queue: [], queueIdx: 0,
  plTitle: "", plCover: null, plGrad: undefined,
  shuffle: false,
  repeat: "off",
  playbackRate: 1,
  sleepUntil: null,
  buffering: false,
  error: null,
  uiMode: "mini",
  floatX: 16,
  floatY: 0,
  edgeSide: "right",
};
const _fns = new Set<() => void>();
let _playbackIntent = false;
let _interruptedBySystem = false;
let _resumeTimers: number[] = [];
let _sleepTimerId: number | null = null;
/** Original queue order before shuffle — restored when shuffle turns off */
let _unshuffledQueue: MusicTrack[] | null = null;

export function getMusicState(): Readonly<MusicStoreState> { return _s; }

export function patchMusicState(patch: Partial<MusicStoreState>): void {
  Object.assign(_s, patch);
  _fns.forEach(f => f());
}

export function subscribeMusicState(fn: () => void): () => void {
  _fns.add(fn);
  return () => _fns.delete(fn);
}

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function playQueueTrack(next: MusicTrack, idx: number): void {
  patchMusicState({
    track: next,
    queueIdx: idx,
    currentTime: 0,
    duration: 0,
    error: null,
    plTitle: next.title,
    plCover: next.cover_url ?? null,
  });
  gAudio.src = next.audio_url ?? "";
  gAudio.muted = _s.muted;
  gAudio.playbackRate = _s.playbackRate;
  gAudio.load();
  musicRequestPlay().catch(() => {});
  syncMediaSession(next);
}

// ── FlexaMusic mount flag — prevents double "ended" handling ─────────────────
let _flexaMounted = false;
export function setFlexaMusicMounted(v: boolean): void { _flexaMounted = v; }

// ── MediaSession helper ───────────────────────────────────────────────────────
function syncMediaSession(t: MusicTrack, playing = true): void {
  if (!("mediaSession" in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.artist,
    artwork: t.cover_url ? [{ src: t.cover_url, sizes: "512x512", type: "image/jpeg" }] : [],
  });
  // ← iOS REQUIRES this to be set explicitly or audio dies in background
  navigator.mediaSession.playbackState = playing ? "playing" : "paused";
}

function syncPositionState(): void {
  if (!("mediaSession" in navigator)) return;
  const dur = gAudio.duration;
  if (!isFinite(dur) || dur <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration:     dur,
      playbackRate: gAudio.playbackRate || 1,
      position:     Math.min(gAudio.currentTime, dur),
    });
  } catch { /* ignore — Safari throws if position > duration on rapid seeks */ }
}

// ── Global controls (work regardless of whether FlexaMusic is mounted) ────────
export function musicRequestPlay(): Promise<void> {
  if (!musicEnabled()) return Promise.resolve();
  _playbackIntent = true;
  return gAudio.play();
}

export function musicRequestPause(): void {
  _playbackIntent = false;
  _interruptedBySystem = false;
  gAudio.pause();
}

/**
 * Soft-pause for in-app audio (chat voice, etc.). Keeps playback intent so
 * music can auto-resume when the interruption ends — unlike musicRequestPause.
 */
export function musicPauseForInterruption(_reason?: string): void {
  if (!_s.track || gAudio.ended) return;
  if (_playbackIntent || !gAudio.paused) {
    _playbackIntent = true;
    _interruptedBySystem = true;
  }
  gAudio.pause();
}

/** Resume only if soft-interrupted and the user did not manually pause/stop. */
export function musicResumeAfterInterruption(_reason?: string): void {
  if (!_interruptedBySystem || !_playbackIntent || !_s.track || gAudio.ended) return;
  if (!gAudio.paused) {
    _interruptedBySystem = false;
    return;
  }
  musicRequestPlay().catch(() => {
    _interruptedBySystem = true;
  });
}

export function isMusicResumeEligible(): boolean {
  return _interruptedBySystem && _playbackIntent;
}

export function musicTogglePlay(): void {
  if (!_s.track) return;
  if (gAudio.paused) musicRequestPlay().catch(() => {});
  else musicRequestPause();
}

/**
 * Advance queue.
 * - wrap=true: user / MediaSession / Bluetooth Next — circular when 2+ tracks
 * - wrap=false: natural track end — only wraps when repeat === "all"
 */
export function musicPlayNext(opts?: { wrap?: boolean }): void {
  const wrap = opts?.wrap === true;
  const q = _s.queue;
  if (!q.length) return;

  if (q.length === 1) {
    if (wrap || _s.repeat === "all" || _s.repeat === "one") {
      const only = q[0];
      if (only?.audio_url) {
        gAudio.currentTime = 0;
        patchMusicState({ currentTime: 0, queueIdx: 0 });
        musicRequestPlay().catch(() => {});
      }
    }
    return;
  }

  let nextIdx = _s.queueIdx + 1;
  if (nextIdx >= q.length) {
    if (wrap || _s.repeat === "all") nextIdx = 0;
    else return;
  }
  const next = q[nextIdx];
  if (next?.audio_url) playQueueTrack(next, nextIdx);
}

/** User / remote Previous — circular at the first track (after the >3s restart rule). */
export function musicPlayPrev(): void {
  // If more than 3s into track, restart it; otherwise go to previous
  if (gAudio.currentTime > 3) {
    gAudio.currentTime = 0;
    patchMusicState({ currentTime: 0 });
    return;
  }
  const q = _s.queue;
  if (!q.length) return;

  if (q.length === 1) {
    const only = q[0];
    if (only?.audio_url) {
      gAudio.currentTime = 0;
      patchMusicState({ currentTime: 0, queueIdx: 0 });
      musicRequestPlay().catch(() => {});
    }
    return;
  }

  let prevIdx = _s.queueIdx - 1;
  if (prevIdx < 0) prevIdx = q.length - 1;
  const prev = q[prevIdx];
  if (prev?.audio_url) playQueueTrack(prev, prevIdx);
}

/** User / remote Next — always circular when the queue has multiple tracks. */
export function musicSkipNext(): void {
  musicPlayNext({ wrap: true });
}

export function shutdownMusic() {
  musicStop();
  patchMusicState({ queue: [], queueIdx: 0 });
  gAudio.removeAttribute("src");
  gAudio.load();
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = null;
    navigator.mediaSession.playbackState = "none";
    for (const action of ["play", "pause", "nexttrack", "previoustrack", "seekto", "seekforward", "seekbackward"] as const) {
      try { navigator.mediaSession.setActionHandler(action, null); } catch { /* unsupported */ }
    }
  }
}

export function musicStop(): void {
  musicRequestPause();
  clearSleepTimer();
  patchMusicState({
    track: null,
    playing: false,
    currentTime: 0,
    duration: 0,
    error: null,
    uiMode: "mini",
  });
}

export function musicSetUiMode(mode: MusicUiMode): void {
  if (_s.uiMode === mode) return;
  patchMusicState({ uiMode: mode });
}

export function musicSetFloatPos(x: number, y: number, edgeSide?: MusicEdgeSide): void {
  patchMusicState({
    floatX: x,
    floatY: y,
    ...(edgeSide ? { edgeSide } : {}),
  });
}

export function musicSeek(t: number): void {
  gAudio.currentTime = t;
  patchMusicState({ currentTime: t });
}

export function musicToggleMute(): void {
  gAudio.muted = !gAudio.muted;
  patchMusicState({ muted: gAudio.muted });
}

export function musicToggleShuffle(): void {
  const next = !_s.shuffle;
  if (next) {
    _unshuffledQueue = [..._s.queue];
    const current = _s.track;
    const rest = _s.queue.filter(t => t.id !== current?.id);
    const shuffled = current ? [current, ...shuffleArray(rest)] : shuffleArray(_s.queue);
    patchMusicState({ shuffle: true, queue: shuffled, queueIdx: current ? 0 : _s.queueIdx });
  } else {
    const restored = _unshuffledQueue ?? _s.queue;
    _unshuffledQueue = null;
    const idx = _s.track ? Math.max(0, restored.findIndex(t => t.id === _s.track!.id)) : 0;
    patchMusicState({ shuffle: false, queue: restored, queueIdx: idx });
  }
}

export function musicCycleRepeat(): MusicRepeatMode {
  const order: MusicRepeatMode[] = ["off", "all", "one"];
  const next = order[(order.indexOf(_s.repeat) + 1) % order.length];
  patchMusicState({ repeat: next });
  return next;
}

export function musicSetPlaybackRate(rate: number): void {
  const clamped = Math.max(0.5, Math.min(2, rate));
  gAudio.playbackRate = clamped;
  patchMusicState({ playbackRate: clamped });
  syncPositionState();
}

export function clearSleepTimer(): void {
  if (_sleepTimerId != null) {
    window.clearTimeout(_sleepTimerId);
    _sleepTimerId = null;
  }
  if (_s.sleepUntil != null) patchMusicState({ sleepUntil: null });
}

/** Pause playback after `minutes` (0 clears). */
export function musicSetSleepTimer(minutes: number): void {
  clearSleepTimer();
  if (!minutes || minutes <= 0) return;
  const until = Date.now() + minutes * 60_000;
  patchMusicState({ sleepUntil: until });
  _sleepTimerId = window.setTimeout(() => {
    musicRequestPause();
    patchMusicState({ sleepUntil: null });
    _sleepTimerId = null;
  }, minutes * 60_000);
}

/**
 * Canonical share URL for WhatsApp / iMessage / Telegram.
 * Same pattern as listing shares (`/api/og/:id`): crawlers read OG HTML here
 * (cover + title + artist). Humans are meta-refreshed to `/music/play/:id`.
 * Avoid sharing bare `/music?track=` or `/music/play/` — SPA index.html OG is
 * the empty marketplace card when a CDN ignores User-Agent.
 */
export function musicShareUrl(trackId: number | string, origin = typeof window !== "undefined" ? window.location.origin : "https://flexamarket.com"): string {
  return `${origin}/api/og/music/${trackId}`;
}

export function musicShareTrack(track?: MusicTrack | null): Promise<void> {
  const t = track ?? _s.track;
  if (!t) return Promise.resolve();
  const url = musicShareUrl(t.id);
  const payload = { title: t.title, text: `${t.title} — ${t.artist}`, url };
  if (navigator.share) {
    return navigator.share(payload).catch(() => {
      return navigator.clipboard?.writeText(url).then(() => undefined);
    });
  }
  return navigator.clipboard?.writeText(url).then(() => undefined) ?? Promise.resolve();
}

/** Start (or switch to) a track on the singleton engine — used by chrome + demos. */
export function musicPlayTrack(track: MusicTrack, queue?: MusicTrack[], startAt?: number): void {
  if (!musicEnabled()) return;
  const q = queue?.length ? queue : [track];
  const idx =
    typeof startAt === "number" && startAt >= 0
      ? Math.min(startAt, q.length - 1)
      : Math.max(0, q.findIndex((t) => t.id === track.id));
  const next = q[idx] ?? track;
  const metaSec = Number(next.duration_seconds ?? next.duration ?? 0);
  patchMusicState({
    track: next,
    queue: q,
    queueIdx: idx,
    currentTime: 0,
    duration: metaSec > 0 ? metaSec : 0,
    error: null,
    plTitle: next.title,
    plCover: next.cover_url ?? null,
    uiMode: _s.uiMode === "edge_hidden" || _s.uiMode === "floating" ? _s.uiMode : "mini",
  });
  gAudio.src = next.audio_url ?? "";
  gAudio.muted = _s.muted;
  gAudio.playbackRate = _s.playbackRate;
  gAudio.load();
  musicRequestPlay().catch(() => {});
  syncMediaSession(next);
}

// ── Module-level audio event listeners ───────────────────────────────────────
// These fire even when FlexaMusic is unmounted (user navigated away).
if (typeof window !== "undefined") {
  gAudio.addEventListener("timeupdate", () => {
    if (!_s.track) return;
    _s.currentTime = gAudio.currentTime;
    _fns.forEach(f => f());
    syncPositionState(); // keeps iOS lock-screen scrubber in sync
  });
  gAudio.addEventListener("durationchange", () => {
    const d = gAudio.duration;
    if (d && isFinite(d) && d > 0) {
      _s.duration = d;
      _fns.forEach(f => f());
      return;
    }
    // Prefer server metadata over a stuck 0:00 while browser metadata loads.
    const metaSec = Number(_s.track?.duration_seconds ?? _s.track?.duration ?? 0);
    if (metaSec > 0 && (!_s.duration || _s.duration <= 0)) {
      _s.duration = metaSec;
      _fns.forEach(f => f());
    }
  });
  gAudio.addEventListener("loadedmetadata", () => {
    const d = gAudio.duration;
    if (d && isFinite(d) && d > 0) {
      _s.duration = d;
      _fns.forEach(f => f());
      return;
    }
    const metaSec = Number(_s.track?.duration_seconds ?? _s.track?.duration ?? 0);
    if (metaSec > 0 && (!_s.duration || _s.duration <= 0)) {
      _s.duration = metaSec;
      _fns.forEach(f => f());
    }
  });
  gAudio.addEventListener("play",    () => {
    _playbackIntent = true;
    _interruptedBySystem = false;
    _s.playing = true; _fns.forEach(f => f());
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
  });
  gAudio.addEventListener("playing", () => {
    _playbackIntent = true;
    _interruptedBySystem = false;
    _s.playing = true; _fns.forEach(f => f());
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "playing";
    syncPositionState();
  });
  gAudio.addEventListener("pause", () => {
    if (_playbackIntent && _s.track && !gAudio.ended) {
      _interruptedBySystem = true;
    }
    _s.playing = false; _fns.forEach(f => f());
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
  });
  gAudio.addEventListener("waiting", () => {
    if (!_s.track) return;
    _s.buffering = true; _fns.forEach(f => f());
  });
  gAudio.addEventListener("canplay", () => {
    if (!_s.buffering) return;
    _s.buffering = false; _fns.forEach(f => f());
  });
  gAudio.addEventListener("error", () => {
    if (!_s.track) return;
    _s.buffering = false;
    _s.error = "Playback failed. Check your connection and try again.";
    _fns.forEach(f => f());
  });
  gAudio.addEventListener("ended",   () => {
    // Keep playback intent through auto-advance so the next track (and
    // post-interrupt resume) still plays — never die into silence mid-session.
    _interruptedBySystem = false;
    _s.playing = false;
    _fns.forEach(f => f());
    // Auto-advance queue — but only when FlexaMusic is not mounted
    // (FlexaMusic handles it locally via its own "ended" listener when mounted)
    if (!_flexaMounted) {
      if (_s.repeat === "one" && _s.track) {
        gAudio.currentTime = 0;
        _playbackIntent = true;
        musicRequestPlay().catch(() => {});
      } else {
        const hasNext =
          !!_s.queue[_s.queueIdx + 1]?.audio_url ||
          _s.repeat === "all" ||
          _s.queue.length > 0;
        _playbackIntent = hasNext;
        void maybeStartMusicAdBreak({
          hasNextSong: hasNext,
          onContinue: () => musicPlayNext({ wrap: true }),
        }).then((started) => {
          if (!started) musicPlayNext({ wrap: true });
        });
      }
    }
  });

  // Safari may throttle timeupdate after the Music screen unmounts. The
  // persistent mini-player reads this store directly, so it needs its own
  // reconciliation loop rather than depending on FlexaMusic being mounted.
  // Deliberately do not gate on readyState: iOS can report useful currentTime
  // while readyState is transiently zero during a range refill.
  window.setInterval(() => {
    if (!_s.track) return;
    const actuallyPlaying = !gAudio.paused && !gAudio.ended;
    const nextTime = Number.isFinite(gAudio.currentTime) ? gAudio.currentTime : _s.currentTime;
    if (_s.playing === actuallyPlaying && (!actuallyPlaying || _s.currentTime === nextTime)) return;
    _s.playing = actuallyPlaying;
    if (actuallyPlaying) _s.currentTime = nextTime;
    _fns.forEach(f => f());
    if (actuallyPlaying) syncPositionState();
  }, 250);

  // Phone calls, Siri, alarms, and other OS audio interruptions pause Safari's
  // audio element without representing a user pause. Remember playback intent
  // and retry when the page becomes active again, preserving currentTime.
  const scheduleInterruptionResume = () => {
    if (!_interruptedBySystem || !_playbackIntent || !_s.track || gAudio.ended) return;
    _resumeTimers.forEach(id => window.clearTimeout(id));
    _resumeTimers = [0, 400, 1200].map(delay => window.setTimeout(() => {
      if (!_interruptedBySystem || !_playbackIntent || !_s.track || !gAudio.paused || gAudio.ended) return;
      musicRequestPlay().catch(() => {
        // Keep the interruption flag set so a later pageshow/focus event can retry.
        _interruptedBySystem = true;
      });
    }, delay));
  };

  const markBackgroundInterruption = () => {
    if (_playbackIntent && _s.track && !gAudio.ended) _interruptedBySystem = true;
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) markBackgroundInterruption();
    else scheduleInterruptionResume();
  });
  window.addEventListener("pagehide", markBackgroundInterruption);
  window.addEventListener("blur", markBackgroundInterruption);
  window.addEventListener("pageshow", scheduleInterruptionResume);
  window.addEventListener("focus", scheduleInterruptionResume);

  // MediaSession action handlers — persist globally
  if ("mediaSession" in navigator) {
    navigator.mediaSession.setActionHandler("play",          () => musicRequestPlay().catch(() => {}));
    navigator.mediaSession.setActionHandler("pause",         () => musicRequestPause());
    // FlexaMusic re-registers these handlers on every track/play change using
    // the same global functions, so the _flexaMounted guard is no longer needed.
    navigator.mediaSession.setActionHandler("nexttrack",     () => musicSkipNext());
    navigator.mediaSession.setActionHandler("previoustrack", () => musicPlayPrev());
    navigator.mediaSession.setActionHandler("seekto", d => {
      if (d.seekTime != null) musicSeek(d.seekTime);
    });
    // iOS shows ±10 s skip buttons on lock screen — wire them up
    navigator.mediaSession.setActionHandler("seekforward", d => {
      musicSeek(Math.min(gAudio.currentTime + (d.seekOffset ?? 10), gAudio.duration || 0));
    });
    navigator.mediaSession.setActionHandler("seekbackward", d => {
      musicSeek(Math.max(gAudio.currentTime - (d.seekOffset ?? 10), 0));
    });
  }
}

/** Same singleton the React tree uses — for QA / visual demos. */
if (typeof window !== "undefined") {
  (window as any).__flexaMusicStore = {
    getMusicState,
    patchMusicState,
    musicPlayTrack,
    musicSetUiMode,
    musicSetFloatPos,
    musicTogglePlay,
    musicStop,
    musicSeek,
    gAudio,
  };
}
