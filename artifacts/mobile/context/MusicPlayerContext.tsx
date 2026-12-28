/**
 * React bridge over the singleton musicPlayer.ts engine.
 * Ensures one audio session app-wide (tabs, mini player, full player).
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { absoluteMusicUrl, type MusicTrack as ApiTrack } from "@/lib/musicApi";
import {
  getPlayerState,
  hydrateMusicPlayer,
  next,
  playTrack as enginePlayTrack,
  previous,
  seek,
  setMusicPlayerAuthToken,
  setMusicUiMode,
  setRepeat,
  setShuffle,
  stopPlayer,
  subscribeMusicPlayer,
  togglePlayPause,
  type PlayerState,
} from "@/lib/musicPlayer";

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
  lyrics?: string | null;
  is_for_sale?: boolean;
  price?: number | null;
  price_usd?: number | null;
};

export type RepeatMode = "off" | "all" | "one";

type MusicPlayerApi = {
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

function toApiTrack(t: ApiTrack | MusicTrack): ApiTrack {
  return {
    id: t.id,
    title: t.title,
    artist: (t.artist ?? "") as string,
    album: t.album ?? null,
    cover_url: (t as any).cover_url ?? (t as any).coverUrl ?? null,
    audio_url: (t as any).audio_url ?? (t as any).audioUrl ?? null,
    duration_seconds: (t as any).duration_seconds ?? (t as any).durationSeconds ?? null,
    lyrics: (t as any).lyrics ?? null,
  };
}

function fromEngine(t: ApiTrack | null): MusicTrack | null {
  if (!t) return null;
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    album: t.album,
    coverUrl: t.cover_url,
    cover_url: t.cover_url,
    audioUrl: t.audio_url,
    audio_url: t.audio_url,
    durationSeconds: t.duration_seconds,
    duration_seconds: t.duration_seconds,
    lyrics: (t as any).lyrics ?? null,
  };
}

export function coverOf(t: MusicTrack | null) {
  if (!t) return null;
  return absoluteMusicUrl(t.coverUrl || t.cover_url || null);
}

export function MusicPlayerProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [state, setState] = useState<PlayerState>(getPlayerState());
  const [expanded, setExpandedState] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sale / paid tracks stream through `/api/music/stream/*` and require Bearer auth.
  useEffect(() => {
    setMusicPlayerAuthToken(token);
    // If the last failure was auth, retry once the user signs in.
    if (token && getPlayerState().lastErrorCode === "MUSIC_STREAM_AUTH_REQUIRED") {
      void togglePlayPause();
    }
  }, [token]);

  useEffect(() => {
    void hydrateMusicPlayer({ autoplay: false });
    return subscribeMusicPlayer(setState);
  }, []);

  useEffect(() => {
    setExpandedState(state.uiMode === "full");
  }, [state.uiMode]);

  const playTrack = useCallback(async (t: MusicTrack, q?: MusicTrack[], index?: number) => {
    setError(null);
    try {
      const list = (q && q.length ? q : [t]).map(toApiTrack);
      const idx =
        typeof index === "number"
          ? index
          : Math.max(0, list.findIndex((x) => x.id === t.id));
      await enginePlayTrack(list[idx] || toApiTrack(t), list);
      setMusicUiMode("mini");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Playback failed");
    }
  }, []);

  const togglePlay = useCallback(async () => {
    try {
      await togglePlayPause();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Playback failed");
    }
  }, []);

  const playNext = useCallback(async () => {
    await next();
  }, []);

  const playPrev = useCallback(async () => {
    await previous();
  }, []);

  const seekTo = useCallback(async (ms: number) => {
    await seek(ms);
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle(!getPlayerState().shuffle);
  }, []);

  const cycleRepeat = useCallback(() => {
    const order: RepeatMode[] = ["off", "all", "one"];
    const cur = getPlayerState().repeat;
    const i = order.indexOf(cur);
    setRepeat(order[(i + 1) % order.length]);
  }, []);

  const setExpanded = useCallback((v: boolean) => {
    setExpandedState(v);
    setMusicUiMode(v ? "full" : "mini");
  }, []);

  const stop = useCallback(async () => {
    await stopPlayer();
    setExpandedState(false);
  }, []);

  const api = useMemo<MusicPlayerApi>(
    () => ({
      track: fromEngine(state.track),
      queue: state.queue.map((t) => fromEngine(t)!),
      queueIndex: state.index,
      playing: state.isPlaying,
      buffering: state.loading,
      positionMs: state.positionMillis,
      durationMs: state.durationMillis,
      shuffle: state.shuffle,
      repeat: state.repeat,
      error: state.lastError || error,
      expanded,      playTrack,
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
      state,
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
