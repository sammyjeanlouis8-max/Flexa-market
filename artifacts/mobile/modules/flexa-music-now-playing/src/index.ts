/**
 * JS bridge for Flexa Music Now Playing / MediaSession.
 *
 * Bluetooth / car AVRCP action buttons (play, pause, next, previous) require the
 * native FlexaMusicNowPlaying module + MediaBrowserService / MPRemoteCommandCenter.
 * OTA JS alone cannot register those controls on an older binary — a new EAS
 * iOS/Android build is required after native module changes.
 *
 * On current binaries without the module linked, all calls no-op so OTA JS can
 * still ship safely for non-native surfaces.
 *
 * Uses runtime require() for expo-modules-core so mobile `tsc` does not depend
 * on that package being a direct workspace dependency (CI typecheck).
 */
import { NativeModules, Platform } from "react-native";

export type NowPlayingPayload = {
  title: string;
  artist: string;
  album?: string | null;
  artworkUrl?: string | null;
  durationMs?: number;
  positionMs?: number;
  isPlaying?: boolean;
  /** Used by iOS Live Activity / Dynamic Island identity. */
  trackId?: number;
};

export type RemoteCommand =
  | { type: "play" }
  | { type: "pause" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "seek"; positionMs: number }
  | { type: "stop" };

type NativeShape = {
  updateNowPlaying?: (payload: NowPlayingPayload) => Promise<void> | void;
  updatePlaybackState?: (isPlaying: boolean, positionMs: number) => Promise<void> | void;
  clearNowPlaying?: () => Promise<void> | void;
};

type EmitterLike = {
  addListener: (
    event: string,
    listener: (event: Record<string, unknown>) => void,
  ) => { remove: () => void };
};

let native: NativeShape | null = null;
let emitter: EmitterLike | null = null;

function loadNativeBridge(): void {
  if (native) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoModules = require("expo-modules-core") as {
      requireNativeModule?: (name: string) => NativeShape;
      NativeModulesProxy?: Record<string, NativeShape | undefined>;
      EventEmitter?: new (mod: unknown) => EmitterLike;
    };
    if (typeof expoModules.requireNativeModule === "function") {
      native = expoModules.requireNativeModule("FlexaMusicNowPlaying");
    } else {
      native = expoModules.NativeModulesProxy?.FlexaMusicNowPlaying ?? null;
    }
    if (native && typeof expoModules.EventEmitter === "function") {
      emitter = new expoModules.EventEmitter(native);
    }
  } catch {
    native = (NativeModules as Record<string, NativeShape | undefined>).FlexaMusicNowPlaying ?? null;
  }
}

loadNativeBridge();

export function isNowPlayingNativeAvailable(): boolean {
  return typeof native?.updateNowPlaying === "function";
}

export async function updateNowPlaying(payload: NowPlayingPayload): Promise<void> {
  if (!native?.updateNowPlaying) return;
  try {
    await native.updateNowPlaying(payload);
  } catch {
    /* non-fatal — never break AV playback */
  }
}

export async function updatePlaybackState(isPlaying: boolean, positionMs: number): Promise<void> {
  if (!native?.updatePlaybackState) return;
  try {
    await native.updatePlaybackState(isPlaying, positionMs);
  } catch {
    /* */
  }
}

export async function clearNowPlaying(): Promise<void> {
  if (!native?.clearNowPlaying) return;
  try {
    await native.clearNowPlaying();
  } catch {
    /* */
  }
}

export function subscribeRemoteCommands(listener: (cmd: RemoteCommand) => void): () => void {
  loadNativeBridge();
  if (!emitter?.addListener) return () => undefined;
  const sub = emitter.addListener("onRemoteCommand", (event) => {
    const type = String(event?.type || "");
    if (type === "play") listener({ type: "play" });
    else if (type === "pause") listener({ type: "pause" });
    else if (type === "next") listener({ type: "next" });
    else if (type === "previous") listener({ type: "previous" });
    else if (type === "stop") listener({ type: "stop" });
    else if (type === "seek") {
      listener({ type: "seek", positionMs: Math.max(0, Number(event?.positionMs) || 0) });
    }
  });
  return () => {
    try {
      sub.remove();
    } catch {
      /* */
    }
  };
}

export function nowPlayingPlatformLabel(): string {
  if (!isNowPlayingNativeAvailable()) {
    return `pending-native-build:${Platform.OS}`;
  }
  return `active:${Platform.OS}`;
}
