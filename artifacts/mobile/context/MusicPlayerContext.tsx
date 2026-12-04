/**
 * Global Flexa Music player — single expo-av session, queue, mini + full player.
 * Background audio via staysActiveInBackground + app.json UIBackgroundModes audio.
 */
import { Audio, AVPlaybackStatus, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, AppStateStatus } from "react-native";
import { apiRequest } from "@/lib/request";

export type MusicTrack = {
  id: number;
  title: string;
  artist?: string | null;
  album?: string | null;
  coverUrl?: string | null;
  cover_url?: string | null;
  audioUrl?: string | null;
  audio_url?: string | null;
  durationSeconds?: number | null;
  duration_seconds?: number | null;
};

export type RepeatMode = "off" | "all" | "one";

type MusicPlayerState = {
  track: MusicTrack | null;
  queue: MusicTrack[];
  queueIndex: number;
  playing: boolean;
  buffering: boolean;
  positionMs: number;
  durationMs: number;
  shuffle: boolean;
  repeat: RepeatMode;
  error: string | null;
  expanded: boolean;
};

type MusicPlayerApi = MusicPlayerState & {
  playTrack: (track: MusicTrack, queue?: MusicTrack[], index?: number) => Promise<void>;
  togglePlay: () => Promise<void>;
  playNext: () => Promise<void>;
  playPrev: () => Promise<void>;
  seekTo: (ms: number) => Promise<void>;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setExpanded: (v: boolean) => void;
  stop: () => Promise<void>;
  coverOf: (t: MusicTrack | null) => string | null;
};

const MusicPlayerContext = createContext<MusicPlayerApi | null>(null);

function coverOf(t: MusicTrack | null) {
  if (!t) return null;
  return t.coverUrl || t.cover_url || null;
}

async function resolveStreamUrl(track: MusicTrack): Promise<string | null> {
  try {
    const res = await apiRequest<{ url?: string; streamUrl?: string }>(`/music/stream-url/${track.id}`);
    return res.url || res.streamUrl || track.audioUrl || track.audio_url || null;
  } catch {
    return track.audioUrl || track.audio_url || null;
  }
}

export function MusicPlayerProvider({ children }: { children: React.ReactNode }) {
  const soundRef = useRef<Audio.Sound | null>(null);
  const unshuffledRef = useRef<MusicTrack[] | null>(null);
  const queueRef = useRef<MusicTrack[]>([]);
  const indexRef = useRef(0);
  const repeatRef = useRef<RepeatMode>("off");
  const advancingRef = useRef(false);

  const [track, setTrack] = useState<MusicTrack | null>(null);
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => {
    indexRef.current = queueIndex;
  }, [queueIndex]);
  useEffect(() => {
    repeatRef.current = repeat;
  }, [repeat]);

  useEffect(() => {
    void Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      interruptionModeIOS: InterruptionModeIOS.DoNotMix,
      shouldDuckAndroid: true,
      interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
      playThroughEarpieceAndroid: false,
    });
  }, []);

  const unloadSound = useCallback(async () => {
    const s = soundRef.current;
    soundRef.current = null;
    if (s) {
      try {
        s.setOnPlaybackStatusUpdate(null);
        await s.stopAsync();
        await s.unloadAsync();
      } catch {
        /* ignore */
      }
    }
  }, []);

  const loadAndPlay = useCallback(
    async (next: MusicTrack, list: MusicTrack[], idx: number) => {
      setError(null);
      setBuffering(true);
      setTrack(next);
      setQueue(list);
      setQueueIndex(idx);
      queueRef.current = list;
      indexRef.current = idx;

      const url = await resolveStreamUrl(next);
      if (!url) {
        setBuffering(false);
        setError("Stream unavailable");
        setPlaying(false);
        return;
      }

      await unloadSound();
      try {
        const { sound } = await Audio.Sound.createAsync(
          { uri: url },
          { shouldPlay: true, progressUpdateIntervalMillis: 500 },
          (status: AVPlaybackStatus) => {
            if (!status.isLoaded) {
              if (status.error) setError(status.error);
              return;
            }
            setPlaying(status.isPlaying);
            setBuffering(status.isBuffering);
            setPositionMs(status.positionMillis ?? 0);
            setDurationMs(status.durationMillis ?? 0);
            if (status.didJustFinish && !status.isLooping) {
              void (async () => {
                if (advancingRef.current) return;
                advancingRef.current = true;
                try {
                  const mode = repeatRef.current;
                  const q = queueRef.current;
                  const i = indexRef.current;
                  if (mode === "one") {
                    await sound.setPositionAsync(0);
                    await sound.playAsync();
                    return;
                  }
                  if (i + 1 < q.length) {
                    await loadAndPlay(q[i + 1], q, i + 1);
                  } else if (mode === "all" && q.length > 0) {
                    await loadAndPlay(q[0], q, 0);
                  } else {
                    setPlaying(false);
                  }
                } finally {
                  advancingRef.current = false;
                }
              })();
            }
          },
        );
        soundRef.current = sound;
        setPlaying(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Playback failed");
        setPlaying(false);
      } finally {
        setBuffering(false);
      }
    },
    [unloadSound],
  );

  const playTrack = useCallback(
    async (t: MusicTrack, q?: MusicTrack[], index?: number) => {
      const list = q && q.length ? q : [t];
      const idx = typeof index === "number" ? index : Math.max(0, list.findIndex((x) => x.id === t.id));
      unshuffledRef.current = null;
      setShuffle(false);
      await loadAndPlay(list[idx] || t, list, idx >= 0 ? idx : 0);
    },
    [loadAndPlay],
  );

  const togglePlay = useCallback(async () => {
    const s = soundRef.current;
    if (!s) {
      if (track) await loadAndPlay(track, queueRef.current.length ? queueRef.current : [track], indexRef.current);
      return;
    }
    const st = await s.getStatusAsync();
    if (!st.isLoaded) return;
    if (st.isPlaying) await s.pauseAsync();
    else await s.playAsync();
  }, [loadAndPlay, track]);

  const playNext = useCallback(async () => {
    const q = queueRef.current;
    const i = indexRef.current;
    if (!q.length) return;
    if (i + 1 < q.length) await loadAndPlay(q[i + 1], q, i + 1);
    else if (repeatRef.current === "all") await loadAndPlay(q[0], q, 0);
  }, [loadAndPlay]);

  const playPrev = useCallback(async () => {
    const s = soundRef.current;
    if (s) {
      const st = await s.getStatusAsync();
      if (st.isLoaded && (st.positionMillis ?? 0) > 3000) {
        await s.setPositionAsync(0);
        return;
      }
    }
    const q = queueRef.current;
    const i = indexRef.current;
    if (i > 0) await loadAndPlay(q[i - 1], q, i - 1);
    else if (s) await s.setPositionAsync(0);
  }, [loadAndPlay]);

  const seekTo = useCallback(async (ms: number) => {
    const s = soundRef.current;
    if (!s) return;
    await s.setPositionAsync(Math.max(0, ms));
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => {
      const next = !prev;
      const current = queueRef.current[indexRef.current];
      if (next) {
        unshuffledRef.current = [...queueRef.current];
        const rest = queueRef.current.filter((_, i) => i !== indexRef.current);
        for (let i = rest.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [rest[i], rest[j]] = [rest[j], rest[i]];
        }
        const shuffled = current ? [current, ...rest] : rest;
        setQueue(shuffled);
        setQueueIndex(0);
        queueRef.current = shuffled;
        indexRef.current = 0;
      } else if (unshuffledRef.current) {
        const orig = unshuffledRef.current;
        unshuffledRef.current = null;
        const idx = current ? Math.max(0, orig.findIndex((t) => t.id === current.id)) : 0;
        setQueue(orig);
        setQueueIndex(idx);
        queueRef.current = orig;
        indexRef.current = idx;
      }
      return next;
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"));
  }, []);

  const stop = useCallback(async () => {
    await unloadSound();
    setPlaying(false);
    setTrack(null);
    setPositionMs(0);
    setExpanded(false);
  }, [unloadSound]);

  // Resume after interruptions when app returns to foreground
  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === "active" && soundRef.current) {
        void soundRef.current.getStatusAsync().then((st) => {
          if (st.isLoaded && !st.isPlaying && playing) {
            void soundRef.current?.playAsync();
          }
        });
      }
    };
    const sub = AppState.addEventListener("change", onChange);
    return () => sub.remove();
  }, [playing]);

  useEffect(() => {
    return () => {
      void unloadSound();
    };
  }, [unloadSound]);

  const api = useMemo<MusicPlayerApi>(
    () => ({
      track,
      queue,
      queueIndex,
      playing,
      buffering,
      positionMs,
      durationMs,
      shuffle,
      repeat,
      error,
      expanded,
      playTrack,
      togglePlay,
      playNext,
      playPrev,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      setExpanded,
      stop,
      coverOf,
    }),
    [
      track,
      queue,
      queueIndex,
      playing,
      buffering,
      positionMs,
      durationMs,
      shuffle,
      repeat,
      error,
      expanded,
      playTrack,
      togglePlay,
      playNext,
      playPrev,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      stop,
    ],
  );

  return <MusicPlayerContext.Provider value={api}>{children}</MusicPlayerContext.Provider>;
}

export function useMusicPlayer() {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) throw new Error("useMusicPlayer must be used within MusicPlayerProvider");
  return ctx;
}

export function useMusicPlayerOptional() {
  return useContext(MusicPlayerContext);
}
