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

/** UI presentation only — never owns a second audio engine. */
export type MusicUiMode = "full" | "mini" | "floating" | "edge_hidden";

export type EdgeSide = "left" | "right";

export type PlayerState = {
  queue: MusicTrack[];
  index: number;
  track: MusicTrack | null;
  isPlaying: boolean;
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
let repeat: PlayerState["repeat"] = "off";
let isPlaying = false;
/** User/engine intent to keep playing (survives unload gaps during skip). */
let playbackIntent = false;
let positionMillis = 0;
let durationMillis = 0;
let loading = false;
let adBreakActive = false;
let uiMode: MusicUiMode = "mini";
let floatX = 24;
let floatY = 120;
let edgeSide: EdgeSide = "right";
const listeners = new Set<Listener>();
const adBreakListeners = new Set<AdBreakListener>();
let audioModeReady = false;
let adBreakHandler: AdBreakHandler | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let hydratePromise: Promise<void> | null = null;
let appStateWired = false;
let wasPlayingBeforeInterrupt = false;
/** Monotonic load generation — stale createAsync results must be discarded. */
let loadSeq = 0;
/** Serialize setQueue / next / previous / toggle so they never overlap. */
let opChain: Promise<void> = Promise.resolve();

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
  };
}

function emit() {
  const s = snapshot();
  for (const l of listeners) l(s);
  schedulePersist();
}

function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    void persistNow();
  }, 400);
}

async function persistNow() {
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
  if (appStateWired) return;
  appStateWired = true;
  AppState.addEventListener("change", (next: AppStateStatus) => {
    if (next === "background" || next === "inactive") {
      wasPlayingBeforeInterrupt = playbackIntent || isPlaying;
      void persistNow();
      return;
    }
    if (next === "active") {
      // After calls / interruptions, resume if we intended to keep playing.
      if (wasPlayingBeforeInterrupt && sound && !adBreakActive && playbackIntent) {
        void sound.getStatusAsync().then((st) => {
          if (st.isLoaded && !st.isPlaying) void sound?.playAsync();
        });
      }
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
  try {
    await Audio.setAudioModeAsync({ ...MUSIC_AUDIO_MODE });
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

/** Pause music + reclaim session when another media surface takes focus. */
export async function yieldToExternalAudio(reason?: string) {
  void reason;
  playbackIntent = false;
  await pause();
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
  const nextIndex = index + 1;
  if (nextIndex < queue.length) return true;
  return repeat === "all" && queue.length > 0;
}

async function continueAfterAdBreak() {
  if (!queueHasNextAfterCurrent()) return;
  await nextInternal(true);
}

async function handleNaturalTrackEnd() {
  const intendsPlay = playbackIntent || isPlaying;

  if (repeat === "one" && sound) {
    try {
      await sound.setPositionAsync(0);
      await sound.playAsync();
      playbackIntent = true;
      isPlaying = true;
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

  // Queue ending into silence — never burn an ad; leave the counter as-is.
  if (!hasNext) {
    playbackIntent = false;
    isPlaying = false;
    emit();
    return;
  }

  if (adBreakActive) {
    await nextInternal(intendsPlay);
    return;
  }

  if (shouldBreak && adBreakHandler) {
    await resetAdCounter();
    await pause();
    setAdBreakActive(true);
    try {
      await adBreakHandler({
        intendsPlay,
        continueQueue: continueAfterAdBreak,
      });
    } finally {
      setAdBreakActive(false);
    }
    return;
  }
  await nextInternal(intendsPlay);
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
  if (st.isPlaying) playbackIntent = true;
  emit();
  if (adBreakActive) return;
  if (st.didJustFinish && !st.isLooping) {
    void handleNaturalTrackEnd();
  }
}

async function resolvePlayableUrl(track: MusicTrack): Promise<string> {
  const direct = absoluteMusicUrl(track.audio_url);
  if (direct) return direct;
  return fetchMusicStreamUrl(track.id);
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
  if (!queue.length) return;
  const i = Math.max(0, Math.min(nextIndex, queue.length - 1));
  index = i;
  const track = queue[i];
  const seq = ++loadSeq;
  playbackIntent = autoplay;
  loading = true;
  isPlaying = false;
  emit();
  await unload();
  if (seq !== loadSeq) return;
  await ensureAudioMode();
  if (seq !== loadSeq) return;
  try {
    const uri = await resolvePlayableUrl(track);
    if (seq !== loadSeq) return;
    const { sound: s } = await Audio.Sound.createAsync(
      { uri },
      {
        shouldPlay: autoplay && playbackIntent,
        progressUpdateIntervalMillis: 500,
        isLooping: repeat === "one",
        positionMillis: resumeAt && resumeAt > 0 ? resumeAt : 0,
      },
    );
    // Newer next/prev/play won the race — kill this orphan immediately.
    if (seq !== loadSeq) {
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
  } catch {
    if (seq === loadSeq) {
      isPlaying = false;
      playbackIntent = false;
    }
  } finally {
    if (seq === loadSeq) {
      loading = false;
      emit();
    }
  }
}

export async function setQueue(tracks: MusicTrack[], startAt = 0) {
  return enqueueOp(async () => {
    queue = tracks;
    if (!tracks.length) {
      loadSeq += 1;
      playbackIntent = false;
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
  return enqueueOp(async () => {
    if (adBreakActive) return;
    // Pause while a skip/load is in flight — cancel autoplay intent.
    if (loading) {
      if (playbackIntent || isPlaying) {
        playbackIntent = false;
        isPlaying = false;
        emit();
      } else {
        playbackIntent = true;
        emit();
      }
      return;
    }
    if (!sound) {
      if (queue.length) {
        playbackIntent = true;
        await loadIndex(index, true, positionMillis);
      }
      return;
    }
    if (isPlaying || playbackIntent) {
      playbackIntent = false;
      try {
        await sound.pauseAsync();
      } catch {
        /* */
      }
      isPlaying = false;
      emit();
      return;
    }
    playbackIntent = true;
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
  return enqueueOp(async () => {
    if (adBreakActive) return;
    playbackIntent = true;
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
    playbackIntent = false;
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
 * - `wrap: true` (user / remote Next): circular when queue has 2+ tracks.
 * - `wrap: false` (natural track end): only wraps when repeat === "all".
 * Shuffle always picks another track when the queue has 2+ items.
 */
async function nextInternal(autoplay = true, opts?: { wrap?: boolean }) {
  if (adBreakActive) return;
  if (!queue.length) return;

  const wrap = opts?.wrap === true;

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
    if (wrap || repeat === "all" || repeat === "one") {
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
  return enqueueOp(async () => {
    await nextInternal(true, { wrap: true });
  });
}

/** User / remote Previous — circular at the first track (after the >3s restart rule). */
export async function previous() {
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
    await unload();
    queue = [];
    index = 0;
    isPlaying = false;
    positionMillis = 0;
    durationMillis = 0;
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
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    await ensureAudioMode();
    try {
      const raw = await AsyncStorage.getItem(PERSIST_KEY);
      if (!raw) return;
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
      repeat = data.repeat === "all" || data.repeat === "one" ? data.repeat : "off";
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
