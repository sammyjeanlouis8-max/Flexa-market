import { musicEnabled } from "./musicFeature";
/**
 * Singleton Expo AV queue player for Flexa Music.
 * One Audio.Sound only — shared by Mini Player, Full Player, and Music tab.
 *
 * Load serialization: every loadIndex bumps loadSeq; stale creates are
 * force-stopped so next/prev/pause never leave two songs playing.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio, AVPlaybackStatus, AVPlaybackStatusSuccess, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import { AppState, AppStateStatus } from "react-native";
import {
  absoluteMusicUrl,
  fetchMusicStreamUrl,
  type MusicTrack,
} from "./musicApi";
import { recordNaturalSongCompletion, resetAdCounter } from "./musicAdBreak";
import {
  clearNowPlaying,
  subscribeRemoteCommands,
  updateNowPlaying,
  updatePlaybackState,
} from "flexa-music-now-playing";

/** UI presentation only — never owns a second audio engine. */
export type MusicUiMode = "full" | "mini" | "floating" | "edge_hidden";

export type EdgeSide = "left" | "right";

export type PlayerState = {
  queue: MusicTrack[];
  index: number;
  track: MusicTrack | null;
  isPlaying: boolean;
  /**
   * Soft OS/in-app interruption is holding playback. UI should show Pause so the
   * user can cancel auto-resume; vinyl stays still while `isPlaying` is false.
   */
  interrupted: boolean;
  positionMillis: number;
  durationMillis: number;
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  loading: boolean;
  adBreakActive: boolean;
  /** FULL → MINI → FLOATING → EDGE_HIDDEN (shared engine) */
  uiMode: MusicUiMode;
  /** Floating / edge position in screen coords (center of card / handle). */
  floatX: number;
  floatY: number;
  edgeSide: EdgeSide;
  /**
   * When true, mini / floating / edge chrome must not paint (modals, comments
   * sheets). Playback continues — presentation only. Not persisted.
   */
  chromeSuppressed: boolean;
  /** Last load/play failure (auth, purchase, network). Cleared on successful load. */
  lastError: string | null;
  /** Machine-readable stream gate when known. */
  lastErrorCode: string | null;
  /** Epoch ms when sleep timer fires; null if off. */
  sleepEndsAt: number | null;
};

export type MusicAdBreakRequest = {
  intendsPlay: boolean;
  continueQueue: () => Promise<void>;
};

type Listener = (state: PlayerState) => void;
type AdBreakListener = (active: boolean) => void;
type AdBreakHandler = (req: MusicAdBreakRequest) => Promise<void>;

const PERSIST_KEY = "flexa_music_player_v1";

let sound: Audio.Sound | null = null;
let queue: MusicTrack[] = [];
let index = 0;
let shuffle = false;
/** Default "all" so listening never dies at the last queue item (radio continuity). */
let repeat: PlayerState["repeat"] = "all";
let isPlaying = false;
/** User/engine intent to keep playing (survives unload gaps during skip). */
let playbackIntent = false;
/**
 * Soft interruption latch — true when music was paused for a call, voice note,
 * Siri/Assistant, or another app's audio focus, AND the user had not manually
 * paused/closed the player. Cleared on resume or explicit user pause/stop.
 */
let resumeEligible = false;
/** True while an in-app or OS interruption is holding playback paused. */
let interruptHeld = false;
/** Debounced retries so Bluetooth / call focus loss still resumes without AppState flip. */
let resumeRetryTimers: ReturnType<typeof setTimeout>[] = [];
let positionMillis = 0;
let durationMillis = 0;
let loading = false;
let adBreakActive = false;
let uiMode: MusicUiMode = "mini";
let floatX = 24;
let floatY = 120;
let edgeSide: EdgeSide = "right";
/** Ref-count so nested modals/sheets can suppress floating chrome safely. */
let chromeSuppressDepth = 0;
const listeners = new Set<Listener>();
const adBreakListeners = new Set<AdBreakListener>();
let audioModeReady = false;
let adBreakHandler: AdBreakHandler | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let hydratePromise: Promise<void> | null = null;
let appStateWired = false;
/** Monotonic load generation — stale createAsync results must be discarded. */
let loadSeq = 0;
/** Serialize setQueue / next / previous / toggle so they never overlap. */
let opChain: Promise<void> = Promise.resolve();
/** System Now Playing / MediaSession remote command subscription. */
let remoteCommandsWired = false;
let lastNowPlayingTrackId: number | null = null;
/** Bearer token for same-origin `/api/music/stream/*` (sale tracks require auth). */
let authToken: string | null = null;
let lastError: string | null = null;
let lastErrorCode: string | null = null;

/** Play-count session — accumulates actual playback (not seeks/buffer gaps). */
let playSessionId: string | null = null;
let playSessionTrackId: number | null = null;
let playListenedMs = 0;
let playLastPos = 0;
let playReportAt = 0;
/** Impression dedupe for the current session (mirrors web ≥30s rule). */
const impressionSent = new Set<number>();
let sleepTimerHandle: ReturnType<typeof setTimeout> | null = null;
let sleepEndsAt: number | null = null;

function startPlaySession(trackId: number) {
  if (playSessionTrackId === trackId && playSessionId) return;
  playSessionTrackId = trackId;
  playSessionId = `ps-${trackId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  playListenedMs = 0;
  playLastPos = 0;
  playReportAt = 0;
}

function notePlayProgress(trackId: number, positionMs: number, durationMs: number, playing: boolean) {
  if (!playing || !trackId) return;
  startPlaySession(trackId);
  const delta = positionMs - playLastPos;
  // Count forward progress only (ignore seeks backward / large jumps).
  if (delta > 0 && delta < 2500) playListenedMs += delta;
  playLastPos = positionMs;
  const now = Date.now();
  if (now - playReportAt < 5000) return;
  playReportAt = now;
  const sessionId = playSessionId;
  if (!sessionId) return;
  void import("./engagementApi")
    .then(({ reportMusicPlayProgress }) =>
      reportMusicPlayProgress({
        trackId,
        sessionId,
        listenedMs: playListenedMs,
        durationMs,
        completed: durationMs > 0 && positionMs >= durationMs - 500,
      }),
    )
    .catch(() => undefined);

  // Artist CPM impressions — once per track after ≥31s of forward listen (web parity).
  if (playListenedMs >= 31_000 && !impressionSent.has(trackId)) {
    impressionSent.add(trackId);
    void import("./musicApi")
      .then(({ reportMusicImpression }) =>
        reportMusicImpression(
          {
            trackId,
            sessionId,
            listeningSeconds: Math.floor(playListenedMs / 1000),
          },
          { token: authToken },
        ),
      )
      .catch(() => undefined);
  }
}

/** Sleep timer — pause after `ms` (null clears). */
export function setMusicSleepTimer(ms: number | null) {
  if (sleepTimerHandle) {
    clearTimeout(sleepTimerHandle);
    sleepTimerHandle = null;
  }
  sleepEndsAt = null;
  if (ms == null || ms <= 0) {
    emit();
    return;
  }
  sleepEndsAt = Date.now() + ms;
  sleepTimerHandle = setTimeout(() => {
    sleepTimerHandle = null;
    sleepEndsAt = null;
    void pause();
  }, ms);
  emit();
}

export function getMusicSleepEndsAt(): number | null {
  return sleepEndsAt;
}

/** Clear auto-resume (user paused, closed player, or emptied queue). */
function clearInterruptResume() {
  resumeEligible = false;
  interruptHeld = false;
  for (const t of resumeRetryTimers) clearTimeout(t);
  resumeRetryTimers = [];
}

/** Retry resume like web (0 / 400 / 1200 / 3000) so brief focus loss still continues. */
function scheduleInterruptResumeRetries(reason: string) {
  for (const t of resumeRetryTimers) clearTimeout(t);
  resumeRetryTimers = [0, 400, 1200, 3000].map((delay) =>
    setTimeout(() => {
      void maybeResumeAfterInterruption(`${reason}-${delay}`);
    }, delay),
  );
}

function enqueueOp<T>(fn: () => Promise<T>): Promise<T> {
  const run = opChain.then(fn, fn);
  opChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function snapshot(): PlayerState {
  return {
    queue: [...queue],
    index,
    track: queue[index] ?? null,
    isPlaying,
    interrupted: interruptHeld && playbackIntent,
    positionMillis,
    durationMillis,
    shuffle,
    repeat,
    loading,
    adBreakActive,
    uiMode,
    floatX,
    floatY,
    edgeSide,
    chromeSuppressed: chromeSuppressDepth > 0,
    lastError,
    lastErrorCode,
    sleepEndsAt,
  };
}

/** Keep the singleton player able to authorize Range streams (sale tracks). */
export function setMusicPlayerAuthToken(token: string | null | undefined) {
  authToken = token?.trim() || null;
}

export function getMusicPlayerAuthToken(): string | null {
  return authToken;
}

function emit() {
  const s = snapshot();
  for (const l of listeners) l(s);
  schedulePersist();
  syncNowPlaying(s);
}

function wireRemoteCommands() {
  if (!musicEnabled()) return;
  if (remoteCommandsWired) return;
  remoteCommandsWired = true;
  removeRemote = subscribeRemoteCommands((cmd) => {
    void (async () => {
      try {
        // Bluetooth / car AVRCP often arrives while JS was backgrounded — reclaim
        // the music audio session before mutating the queue.
        audioModeReady = false;
        await ensureAudioMode();
        switch (cmd.type) {
          case "play":
            await play();
            break;
          case "pause":
            await pause();
            break;
          case "next":
            playbackIntent = true;
            clearInterruptResume();
            await next();
            break;
          case "previous":
            playbackIntent = true;
            clearInterruptResume();
            await previous();
            break;
          case "seek":
            await seek(cmd.positionMs);
            break;
          case "stop":
            await stopPlayer();
            break;
        }
      } catch {
        /* never throw across the native→JS remote bridge */
      }
    })();
  });
}

/** Retain disposers only while Music has an active grant. */
let removeRemote: (() => void) | undefined;
let appSubscription: ReturnType<typeof AppState.addEventListener> | undefined;

export async function shutdownMusic() {
  loadSeq++;
  playbackIntent = false;
  removeRemote?.();
  removeRemote = undefined;
  remoteCommandsWired = false;
  appSubscription?.remove();
  appSubscription = undefined;
  appStateWired = audioModeReady = false;
  hydratePromise = null;
  if (persistTimer) clearTimeout(persistTimer);
  loading = false;
  adBreakHandler = null;
  setAdBreakActive(false);
  setMusicSleepTimer(null);
  await Promise.all([stopPlayer(), clearNowPlaying()]);
}


function syncNowPlaying(s: PlayerState) {
  if (!musicEnabled()) return;
  wireRemoteCommands();
  const track = s.track;
  if (!track) {
    if (lastNowPlayingTrackId != null) {
      lastNowPlayingTrackId = null;
      void clearNowPlaying();
    }
    return;
  }
  const trackChanged = lastNowPlayingTrackId !== track.id;
  lastNowPlayingTrackId = track.id;
  if (trackChanged) {
    void updateNowPlaying({
      title: track.title || "Flexa Music",
      artist: track.artist || "",
      album: track.album ?? null,
      artworkUrl: absoluteMusicUrl(track.cover_url),
      durationMs: s.durationMillis,
      positionMs: s.positionMillis,
      isPlaying: s.isPlaying,
      trackId: Number(track.id) || 0,
    });
  } else {
    void updatePlaybackState(s.isPlaying, s.positionMillis);
  }
}

function schedulePersist() {
  if (!musicEnabled()) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    void persistNow();
  }, 400);
}

async function persistNow() {
  if (!musicEnabled()) return;
  try {
    const payload = {
      queue,
      index,
      positionMillis,
      shuffle,
      repeat,
      uiMode: uiMode === "full" ? "mini" : uiMode,
      floatX,
      floatY,
      edgeSide,
      wasPlaying: playbackIntent || isPlaying,
    };
    await AsyncStorage.setItem(PERSIST_KEY, JSON.stringify(payload));
  } catch {
    /* non-fatal */
  }
}

function setAdBreakActive(on: boolean) {
  if (adBreakActive === on) return;
  adBreakActive = on;
  for (const l of adBreakListeners) l(on);
  emit();
}

export function subscribeMusicPlayer(listener: Listener): () => void {
  listeners.add(listener);
  listener(snapshot());
  return () => listeners.delete(listener);
}

export function subscribeMusicAdBreak(listener: AdBreakListener): () => void {
  adBreakListeners.add(listener);
  listener(adBreakActive);
  return () => adBreakListeners.delete(listener);
}

export function getPlayerState(): PlayerState {
  return snapshot();
}

export function setMusicAdBreakHandler(handler: AdBreakHandler | null) {
  adBreakHandler = handler;
}

function wireAppState() {
  if (!musicEnabled()) return;
  if (appStateWired) return;
  appStateWired = true;
  appSubscription = AppState.addEventListener("change", (next: AppStateStatus) => {
    if (next === "background" || next === "inactive") {
      // Minimize / lock must keep background playback (UIBackgroundModes audio /
      // Android staysActiveInBackground). Only persist — do not treat as a soft interrupt.
      void persistNow();
      return;
    }
    if (next === "active") {
      // Re-publish Now Playing so Bluetooth / car AVRCP rediscovers transport buttons
      // after the session was backgrounded or another app stole the media session.
      if (queue[index]) {
        lastNowPlayingTrackId = null;
        syncNowPlaying(snapshot());
      }
      // Phone/WhatsApp/Siri interruptions often end when the app becomes active again.
      // expo-av native layers also try to resume when shouldPlay stayed true; this is
      // the JS safety net for soft pauses (voice notes) and permanent focus loss.
      void maybeResumeAfterInterruption("appstate-active");
    }
  });
}

const MUSIC_AUDIO_MODE = {
  allowsRecordingIOS: false,
  playsInSilentModeIOS: true,
  staysActiveInBackground: true,
  interruptionModeIOS: InterruptionModeIOS.DoNotMix,
  shouldDuckAndroid: true,
  interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
  playThroughEarpieceAndroid: false,
} as const;

/**
 * Re-apply the music AVAudioSession / Android audio focus after voice, video,
 * or other features change Audio.setAudioModeAsync. Safe to call repeatedly.
 */
export async function applyMusicAudioSession() {
  if (!musicEnabled()) return;
  try {
    await Audio.setAudioModeAsync({ ...MUSIC_AUDIO_MODE });
    if (!musicEnabled()) return;
    audioModeReady = true;
    wireAppState();
  } catch {
    /* non-fatal on web/simulator */
  }
}

async function ensureAudioMode() {
  if (audioModeReady) return;
  await applyMusicAudioSession();
}

/**
 * Soft-pause for another media surface (promo video, voice note, etc.).
 * Preserves queue + position + playback intent so we can resume afterward.
 * Does NOT clear resume eligibility the way user `pause()` / `stopPlayer()` do.
 */
export async function yieldToExternalAudio(reason?: string) {
  await pauseForInterruption(reason || "external");
}

/**
 * Soft-pause for OS / in-app audio interruptions.
 * Same track + position; never advances the queue.
 */
export async function pauseForInterruption(reason?: string) {
  if (!musicEnabled()) return;
  const tag = reason || "interrupt";
  const shouldResumeLater = playbackIntent || isPlaying;
  if (shouldResumeLater) {
    resumeEligible = true;
    interruptHeld = true;
    playbackIntent = true;
    scheduleInterruptResumeRetries(tag);
  }
  if (sound) {
    try {
      const st = await sound.getStatusAsync();
      if (st.isLoaded && typeof st.positionMillis === "number") {
        positionMillis = st.positionMillis;
      }
    } catch {
      /* keep last known positionMillis */
    }
    try {
      await sound.pauseAsync();
    } catch {
      /* */
    }
  }
  isPlaying = false;
  emit();
}

/**
 * Resume only if the interruption latch is set and the user did not manually
 * pause/close during the interruption. Seeks to the saved position if needed.
 */
export async function resumeAfterInterruption(reason?: string) {
  if (!musicEnabled()) return;
  void reason;
  if (!resumeEligible || !playbackIntent || adBreakActive) {
    clearInterruptResume();
    return;
  }
  if (isPlaying) {
    clearInterruptResume();
    return;
  }

  interruptHeld = false;
  resumeEligible = false;
  audioModeReady = false;
  await ensureAudioMode();

  const resumeAt = Math.max(0, positionMillis);
  if (!sound && queue.length) {
    await loadIndex(index, true, resumeAt);
    return;
  }
  if (!sound) return;

  try {
    const st = await sound.getStatusAsync();
    if (st.isLoaded) {
      const current = st.positionMillis ?? 0;
      // Keep the exact pre-interrupt position when the engine drifted or reset.
      if (resumeAt > 0 && Math.abs(current - resumeAt) > 750) {
        await sound.setPositionAsync(resumeAt);
      }
      await sound.playAsync();
      isPlaying = true;
      playbackIntent = true;
      emit();
      return;
    }
  } catch {
    /* fall through to reload */
  }
  await loadIndex(index, true, resumeAt);
}

/** Internal resume helper used by AppState / status updates. */
async function maybeResumeAfterInterruption(reason?: string) {
  if (!resumeEligible || !playbackIntent || adBreakActive || loading) return;
  if (isPlaying) {
    clearInterruptResume();
    return;
  }
  await resumeAfterInterruption(reason);
}

/** Whether music will auto-resume after the current interruption ends. */
export function isMusicResumeEligible(): boolean {
  return resumeEligible && playbackIntent;
}

export function isMusicInterruptHeld(): boolean {
  return interruptHeld;
}

/** Force-stop a Sound instance that may no longer be the active `sound` ref. */
async function disposeSoundInstance(instance: Audio.Sound | null) {
  if (!instance) return;
  try {
    instance.setOnPlaybackStatusUpdate(null);
  } catch {
    /* */
  }
  try {
    await instance.stopAsync();
  } catch {
    /* may already be stopped / unloaded */
  }
  try {
    await instance.unloadAsync();
  } catch {
    /* */
  }
}

async function unload() {
  const current = sound;
  sound = null;
  isPlaying = false;
  await disposeSoundInstance(current);
}

function queueHasNextAfterCurrent(): boolean {
  if (!queue.length) return false;
  if (repeat === "one") return true;
  // Continuous listening: any non-empty queue can keep going (wrap or advance).
  if (playbackIntent && queue.length > 0) return true;
  const nextIndex = index + 1;
  if (nextIndex < queue.length) return true;
  return repeat === "all" && queue.length > 0;
}

async function continueAfterAdBreak() {
  if (!queueHasNextAfterCurrent()) return;
  await nextInternal(true, { wrap: true });
}

async function handleNaturalTrackEnd() {
  // Keep listening through the queue (and wrap) whenever the user/engine still
  // intends to play — never die into silence after a finished track or interrupt.
  const intendsPlay = playbackIntent || resumeEligible || interruptHeld;

  if (repeat === "one" && sound) {
    try {
      await sound.setPositionAsync(0);
      await sound.playAsync();
      playbackIntent = true;
      clearInterruptResume();
      isPlaying = true;
      emit();
    } catch {
      /* */
    }
    return;
  }

  // Always count natural completions — including the final song in a queue.
  // Skips / next() never reach here (only didJustFinish).
  let shouldBreak = false;
  try {
    shouldBreak = await recordNaturalSongCompletion();
  } catch {
    shouldBreak = false;
  }

  const hasNext = queueHasNextAfterCurrent();

  // No queue / no intent → quiet stop (user already paused or emptied queue).
  if (!hasNext || !intendsPlay) {
    playbackIntent = false;
    clearInterruptResume();
    isPlaying = false;
    try {
      if (sound) {
        await sound.setPositionAsync(0);
        await sound.pauseAsync();
      }
    } catch {
      /* */
    }
    positionMillis = 0;
    await unload();
    emit();
    return;
  }

  playbackIntent = true;
  clearInterruptResume();

  if (adBreakActive) {
    await nextInternal(true, { wrap: true });
    return;
  }

  if (shouldBreak && adBreakHandler) {
    await resetAdCounter();
    await pause();
    setAdBreakActive(true);
    try {
      await adBreakHandler({
        intendsPlay: true,
        continueQueue: continueAfterAdBreak,
      });
    } finally {
      setAdBreakActive(false);
    }
    return;
  }
  // wrap:true — last track → first track so playback never stops mid-session.
  await nextInternal(true, { wrap: true });
}

function onStatusUpdate(status: AVPlaybackStatus) {
  if (!status.isLoaded) return;
  const st = status as AVPlaybackStatusSuccess;
  positionMillis = st.positionMillis ?? 0;
  const reported = st.durationMillis ?? 0;
  if (reported > 0) {
    durationMillis = reported;
  } else {
    const track = queue[index];
    const metaSec = Number((track as any)?.duration_seconds ?? (track as any)?.duration ?? 0);
    if (metaSec > 0 && durationMillis <= 0) durationMillis = Math.round(metaSec * 1000);
  }
  isPlaying = st.isPlaying;
  const track = queue[index];
  if (track?.id) {
    notePlayProgress(track.id, positionMillis, durationMillis, !!st.isPlaying);
  }
  if (st.isPlaying) {
    playbackIntent = true;
    // Native AVAudioSession / AudioFocus already resumed — drop soft latch.
    if (interruptHeld || resumeEligible) clearInterruptResume();
  } else if (
    playbackIntent &&
    !loading &&
    !adBreakActive &&
    !st.didJustFinish &&
    // OS interruption keeps shouldPlay true; user pauseAsync clears it.
    st.shouldPlay === true &&
    !st.isBuffering
  ) {
    interruptHeld = true;
    resumeEligible = true;
    scheduleInterruptResumeRetries("status-interrupt");
  }
  emit();
  if (adBreakActive) return;
  if (st.didJustFinish && !st.isLooping) {
    // Serialize with next/pause so dual-load races cannot kill auto-advance.
    void enqueueOp(async () => {
      await handleNaturalTrackEnd();
    });
  }
}

function streamAuthHeaders(): Record<string, string> | undefined {
  if (!authToken) return undefined;
  return { Authorization: `Bearer ${authToken}` };
}

function isSameOriginMusicStream(uri: string): boolean {
  return /\/api\/music\/stream\//i.test(uri);
}

/** stream-url used to Wasabi-sign `cld:` keys → 404; prefer catalog Cloudinary URL. */
function isBrokenCldWasabiUrl(url: string): boolean {
  return /wasabisys\.com\/[^?\s]*cld(%3A|:)/i.test(url);
}

/**
 * Prefer stream-url (Range proxy). Fall back to catalog audio_url when
 * stream-url is gated or returns a broken Cloudinary→Wasabi signature.
 * Sale/Wasabi auth headers still apply when the resolved URI is same-origin.
 */
async function resolvePlayableUrl(track: MusicTrack): Promise<string> {
  const direct = absoluteMusicUrl(track.audio_url);
  try {
    const url = await fetchMusicStreamUrl(track.id, { token: authToken });
    if (isBrokenCldWasabiUrl(url) && direct) return direct;
    return url;
  } catch (e: any) {
    const msg = String(e?.message || "");
    const code =
      /MUSIC_STREAM_PURCHASE_REQUIRED|Purchase required/i.test(msg)
        ? "MUSIC_STREAM_PURCHASE_REQUIRED"
        : /MUSIC_STREAM_AUTH_REQUIRED|Sign in/i.test(msg)
          ? "MUSIC_STREAM_AUTH_REQUIRED"
          : null;
    // Public CDN (Cloudinary) catalog URL can still play when stream-url is gated.
    if (direct && /^https?:\/\//i.test(direct) && !isSameOriginMusicStream(direct)) {
      return direct;
    }
    if (code) {
      lastErrorCode = code;
      lastError =
        code === "MUSIC_STREAM_AUTH_REQUIRED"
          ? "Sign in to play this track"
          : "This track is not available to stream right now.";
      throw e;
    }
    if (direct) return direct;
    throw e;
  }
}

async function applyLooping() {
  if (!sound) return;
  try {
    await sound.setIsLoopingAsync(repeat === "one");
  } catch {
    /* */
  }
}

async function loadIndex(nextIndex: number, autoplay = true, resumeAt?: number) {
  if (!musicEnabled()) return;
  if (!queue.length) return;
  const i = Math.max(0, Math.min(nextIndex, queue.length - 1));
  index = i;
  const track = queue[i];
  const seq = ++loadSeq;
  playbackIntent = autoplay;
  loading = true;
  isPlaying = false;
  lastError = null;
  lastErrorCode = null;
  // Seed duration from catalog metadata so the scrubber is not stuck at 0:00
  // while AV discovers length (or when metadata duration is the only source).
  const metaSec = Number(
    (track as any)?.duration_seconds ?? (track as any)?.durationSeconds ?? (track as any)?.duration ?? 0,
  );
  durationMillis = metaSec > 0 ? Math.round(metaSec * 1000) : 0;
  positionMillis = resumeAt && resumeAt > 0 ? resumeAt : 0;
  emit();
  await unload();
  if (seq !== loadSeq) return;
  await ensureAudioMode();
  if (seq !== loadSeq) return;
  try {
    const uri = await resolvePlayableUrl(track);
    if (seq !== loadSeq) return;
    const headers = streamAuthHeaders();
    const source =
      headers && isSameOriginMusicStream(uri)
        ? { uri, headers }
        : headers
          ? { uri, headers }
          : { uri };
    const { sound: s } = await Audio.Sound.createAsync(
      source,
      {
        shouldPlay: musicEnabled() && autoplay && playbackIntent,
        progressUpdateIntervalMillis: 500,
        isLooping: repeat === "one",
        positionMillis: resumeAt && resumeAt > 0 ? resumeAt : 0,
      },
    );
    // Newer next/prev/play won the race — kill this orphan immediately.
    if (!musicEnabled() || seq !== loadSeq) {
      await disposeSoundInstance(s);
      return;
    }
    // User paused while this load was in flight.
    if (!playbackIntent) {
      try {
        await s.pauseAsync();
      } catch {
        /* */
      }
    }
    sound = s;
    sound.setOnPlaybackStatusUpdate(onStatusUpdate);
    isPlaying = !!(playbackIntent && autoplay);
    if (resumeAt && resumeAt > 0 && !playbackIntent) {
      positionMillis = resumeAt;
    }
    lastError = null;
    lastErrorCode = null;
  } catch (e: any) {
    if (seq === loadSeq) {
      isPlaying = false;
      playbackIntent = false;
      sound = null;
      if (!lastError) {
        const msg = String(e?.message || "Playback failed");
        if (/401|Sign in|AUTH_REQUIRED/i.test(msg)) {
          lastErrorCode = "MUSIC_STREAM_AUTH_REQUIRED";
          lastError = "Sign in to play this track";
        } else if (/403|Purchase required|PURCHASE_REQUIRED/i.test(msg)) {
          lastErrorCode = "MUSIC_STREAM_PURCHASE_REQUIRED";
          lastError = "This track is not available to stream right now.";
        } else {
          lastError = msg;
          lastErrorCode = null;
        }
      }
    }
  } finally {
    if (seq === loadSeq) {
      loading = false;
      emit();
    }
  }
}

export async function setQueue(tracks: MusicTrack[], startAt = 0) {
  if (!musicEnabled()) return;
  return enqueueOp(async () => {
    queue = tracks;
    if (!tracks.length) {
      loadSeq += 1;
      playbackIntent = false;
      clearInterruptResume();
      await unload();
      index = 0;
      isPlaying = false;
      positionMillis = 0;
      durationMillis = 0;
      emit();
      return;
    }
    await loadIndex(startAt, true);
  });
}

export async function playTrack(track: MusicTrack, more?: MusicTrack[]) {
  if (!musicEnabled()) return;
  const list = more?.length ? more : [track];
  const idx = list.findIndex((t) => t.id === track.id);
  await setQueue(list, idx >= 0 ? idx : 0);
  if (uiMode === "full") {
    /* keep full */
  } else {
    setMusicUiMode("mini");
  }
}

export async function togglePlayPause() {
  if (!musicEnabled()) return;
  return enqueueOp(async () => {
    if (adBreakActive) return;
    // Pause while a skip/load is in flight — cancel autoplay intent.
    if (loading) {
      if (playbackIntent || isPlaying) {
        playbackIntent = false;
        clearInterruptResume();
        isPlaying = false;
        emit();
      } else {
        playbackIntent = true;
        clearInterruptResume();
        emit();
      }
      return;
    }
    if (!sound) {
      if (queue.length) {
        playbackIntent = true;
        clearInterruptResume();
        await loadIndex(index, true, positionMillis);
      }
      return;
    }

    // While interrupted, chrome shows Pause (`state.interrupted`) so the user can
    // cancel auto-resume without waiting for the call/focus to end.
    if (isPlaying || ((interruptHeld || resumeEligible) && playbackIntent)) {
      playbackIntent = false;
      clearInterruptResume();
      try {
        await sound.pauseAsync();
      } catch {
        /* */
      }
      isPlaying = false;
      emit();
      return;
    }

    // Idle / user-paused → play
    playbackIntent = true;
    clearInterruptResume();
    try {
      await sound.playAsync();
      isPlaying = true;
    } catch {
      await loadIndex(index, true, positionMillis);
    }
    emit();
  });
}

export async function play() {
  if (!musicEnabled()) return;
  return enqueueOp(async () => {
    if (adBreakActive) return;
    playbackIntent = true;
    clearInterruptResume();
    // Reclaim session in case voice/video left a non-background mode latched.
    audioModeReady = false;
    await ensureAudioMode();
    if (!sound && queue.length) await loadIndex(index, true, positionMillis);
    else if (sound) {
      try {
        await sound.playAsync();
        isPlaying = true;
      } catch {
        await loadIndex(index, true, positionMillis);
      }
      emit();
    }
  });
}

export async function pause() {
  return enqueueOp(async () => {
    // Explicit user/engine pause — never auto-resume afterward.
    playbackIntent = false;
    clearInterruptResume();
    if (sound) {
      try {
        await sound.pauseAsync();
      } catch {
        /* */
      }
    }
    isPlaying = false;
    emit();
  });
}

/**
 * Advance the queue.
 * - `wrap: true` (user Next / natural end with playback intent): circular.
 * - `wrap: false`: only wraps when repeat === "all".
 * Shuffle always picks another track when the queue has 2+ items.
 */
async function nextInternal(autoplay = true, opts?: { wrap?: boolean }) {
  if (adBreakActive) return;
  if (!queue.length) return;

  const wrap = opts?.wrap === true || (autoplay && (repeat === "all" || playbackIntent));

  if (shuffle && queue.length > 1) {
    let r = index;
    let guard = 0;
    while (r === index && guard++ < 32) {
      r = Math.floor(Math.random() * queue.length);
    }
    await loadIndex(r, autoplay);
    return;
  }

  if (queue.length === 1) {
    // Single-track session: keep looping so listening never dies mid-session.
    if (wrap || autoplay || repeat === "all" || repeat === "one") {
      await loadIndex(0, autoplay, 0);
    } else {
      playbackIntent = false;
      isPlaying = false;
      emit();
    }
    return;
  }

  let nextIndex = index + 1;
  if (nextIndex >= queue.length) {
    if (wrap || repeat === "all") {
      nextIndex = 0;
    } else {
      playbackIntent = false;
      await unload();
      isPlaying = false;
      emit();
      return;
    }
  }
  await loadIndex(nextIndex, autoplay);
}

/** User / remote Next — always circular when the queue has multiple tracks. */
export async function next() {
  if (!musicEnabled()) return;
  return enqueueOp(async () => {
    await nextInternal(true, { wrap: true });
  });
}

/** User / remote Previous — circular at the first track (after the >3s restart rule). */
export async function previous() {
  if (!musicEnabled()) return;
  return enqueueOp(async () => {
    if (adBreakActive) return;
    if (positionMillis > 3000 && sound && !loading) {
      try {
        await sound.setPositionAsync(0);
        positionMillis = 0;
        emit();
      } catch {
        /* */
      }
      return;
    }
    if (!queue.length) return;

    if (queue.length === 1) {
      await loadIndex(0, true, 0);
      return;
    }

    if (shuffle && queue.length > 1) {
      let r = index;
      let guard = 0;
      while (r === index && guard++ < 32) {
        r = Math.floor(Math.random() * queue.length);
      }
      await loadIndex(r, true);
      return;
    }

    let prev = index - 1;
    if (prev < 0) prev = queue.length - 1;
    await loadIndex(prev, true);
  });
}

export async function seek(ms: number) {
  if (adBreakActive) return;
  if (sound) await sound.setPositionAsync(Math.max(0, ms));
  else positionMillis = Math.max(0, ms);
  emit();
}

export function setShuffle(on: boolean) {
  shuffle = on;
  emit();
}

export function setRepeat(mode: PlayerState["repeat"]) {
  repeat = mode;
  void applyLooping();
  emit();
}

export async function stopPlayer() {
  return enqueueOp(async () => {
    loadSeq += 1;
    playbackIntent = false;
    clearInterruptResume();
    await unload();
    queue = [];
    index = 0;
    isPlaying = false;
    positionMillis = 0;
    durationMillis = 0;
    lastError = null;
    lastErrorCode = null;
    uiMode = "mini";
    emit();
    try {
      await AsyncStorage.removeItem(PERSIST_KEY);
    } catch {
      /* */
    }
  });
}

/** Change presentation without touching playback. Closing stops audio. */
export function setMusicUiMode(mode: MusicUiMode) {
  if (uiMode === mode) return;
  uiMode = mode;
  emit();
}

/**
 * Hide mini/floating/edge music chrome while a modal or comments sheet is open.
 * Uses a depth counter so nested sheets do not flash the edge handle back on.
 * Does not stop playback.
 */
export function setMusicChromeSuppressed(suppressed: boolean) {
  const next = Math.max(0, chromeSuppressDepth + (suppressed ? 1 : -1));
  if (next === chromeSuppressDepth) return;
  chromeSuppressDepth = next;
  emit();
}

export function isMusicChromeSuppressed(): boolean {
  return chromeSuppressDepth > 0;
}

export function setMusicFloatPosition(x: number, y: number, side?: EdgeSide) {
  floatX = x;
  floatY = y;
  if (side) edgeSide = side;
  emit();
}

export function getMusicUiMode(): MusicUiMode {
  return uiMode;
}

/** Restore queue + position after cold start (does not autoplay by default). */
export async function hydrateMusicPlayer(opts?: { autoplay?: boolean }): Promise<void> {
  if (!musicEnabled()) return;
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    wireRemoteCommands();
    await ensureAudioMode();
    try {
      const raw = await AsyncStorage.getItem(PERSIST_KEY);
      if (!musicEnabled() || !raw) return;
      const data = JSON.parse(raw) as {
        queue?: MusicTrack[];
        index?: number;
        positionMillis?: number;
        shuffle?: boolean;
        repeat?: PlayerState["repeat"];
        uiMode?: MusicUiMode;
        floatX?: number;
        floatY?: number;
        edgeSide?: EdgeSide;
        wasPlaying?: boolean;
      };
      if (!Array.isArray(data.queue) || !data.queue.length) return;
      // If user already started playback, do not clobber with hydrate.
      if (sound || loading || queue.length) return;
      queue = data.queue;
      index = Math.max(0, Math.min(data.index ?? 0, queue.length - 1));
      shuffle = !!data.shuffle;
      repeat =
        data.repeat === "one" || data.repeat === "off" || data.repeat === "all"
          ? data.repeat
          : "all";
      uiMode = data.uiMode === "floating" || data.uiMode === "edge_hidden" ? data.uiMode : "mini";
      if (typeof data.floatX === "number") floatX = data.floatX;
      if (typeof data.floatY === "number") floatY = data.floatY;
      if (data.edgeSide === "left" || data.edgeSide === "right") edgeSide = data.edgeSide;
      const resumeAt = Math.max(0, Number(data.positionMillis) || 0);
      positionMillis = resumeAt;
      const shouldPlay = !!(opts?.autoplay ?? data.wasPlaying);
      await loadIndex(index, shouldPlay, resumeAt);
    } catch {
      /* ignore corrupt cache */
    }
  })();
  return hydratePromise;
}
