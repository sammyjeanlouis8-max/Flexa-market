/**
 * Singleton Expo AV queue player for Flexa Music.
 * One Audio.Sound only — shared by Mini Player, Full Player, and Music tab.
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
      wasPlaying: isPlaying,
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
      wasPlayingBeforeInterrupt = isPlaying;
      void persistNow();
      return;
    }
    if (next === "active") {
      // After calls / interruptions, resume if we intended to keep playing.
      if (wasPlayingBeforeInterrupt && sound && !adBreakActive) {
        void sound.getStatusAsync().then((st) => {
          if (st.isLoaded && !st.isPlaying) void sound?.playAsync();
        });
      }
    }
  });
}

async function ensureAudioMode() {
  if (audioModeReady) return;
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      interruptionModeIOS: InterruptionModeIOS.DoNotMix,
      shouldDuckAndroid: true,
      interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
      playThroughEarpieceAndroid: false,
    });
    audioModeReady = true;
    wireAppState();
  } catch {
    /* non-fatal on web/simulator */
  }
}

async function unload() {
  if (sound) {
    try {
      sound.setOnPlaybackStatusUpdate(null);
      await sound.unloadAsync();
    } catch {
      /* */
    }
    sound = null;
  }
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
  const intendsPlay = isPlaying;

  if (repeat === "one" && sound) {
    try {
      await sound.setPositionAsync(0);
      await sound.playAsync();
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
  if (!hasNext) return;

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
  loading = true;
  emit();
  await unload();
  await ensureAudioMode();
  try {
    const uri = await resolvePlayableUrl(track);
    const { sound: s } = await Audio.Sound.createAsync(
      { uri },
      {
        shouldPlay: autoplay,
        progressUpdateIntervalMillis: 500,
        isLooping: repeat === "one",
        positionMillis: resumeAt && resumeAt > 0 ? resumeAt : 0,
      },
    );
    sound = s;
    sound.setOnPlaybackStatusUpdate(onStatusUpdate);
    isPlaying = autoplay;
    if (resumeAt && resumeAt > 0 && !autoplay) {
      positionMillis = resumeAt;
    }
  } catch {
    isPlaying = false;
  } finally {
    loading = false;
    emit();
  }
}

export async function setQueue(tracks: MusicTrack[], startAt = 0) {
  queue = tracks;
  if (!tracks.length) {
    await unload();
    index = 0;
    isPlaying = false;
    positionMillis = 0;
    durationMillis = 0;
    emit();
    return;
  }
  await loadIndex(startAt, true);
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
  if (adBreakActive) return;
  if (!sound) {
    if (queue.length) await loadIndex(index, true, positionMillis);
    return;
  }
  if (isPlaying) await sound.pauseAsync();
  else await sound.playAsync();
}

export async function play() {
  if (adBreakActive) return;
  if (!sound && queue.length) await loadIndex(index, true, positionMillis);
  else if (sound) await sound.playAsync();
}

export async function pause() {
  if (sound) await sound.pauseAsync();
}

async function nextInternal(autoplay = true) {
  if (adBreakActive) return;
  if (!queue.length) return;
  let nextIndex = index + 1;
  if (nextIndex >= queue.length) {
    if (repeat === "all") nextIndex = 0;
    else {
      await pause();
      return;
    }
  }
  if (shuffle && queue.length > 1) {
    let r = index;
    while (r === index) r = Math.floor(Math.random() * queue.length);
    nextIndex = r;
  }
  await loadIndex(nextIndex, autoplay);
}

export async function next() {
  await nextInternal(true);
}

export async function previous() {
  if (adBreakActive) return;
  if (positionMillis > 3000 && sound) {
    await sound.setPositionAsync(0);
    return;
  }
  if (!queue.length) return;
  let prev = index - 1;
  if (prev < 0) prev = repeat === "all" ? queue.length - 1 : 0;
  await loadIndex(prev, true);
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
