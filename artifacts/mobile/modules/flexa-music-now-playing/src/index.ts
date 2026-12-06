/**
 * JS bridge for Flexa Music Now Playing / MediaSession.
 *
 * Bluetooth / car AVRCP buttons call into this module's `onRemoteCommand` events.
 * As of Expo SDK 52 the native module object IS the EventEmitter — do not wrap it
 * with `new EventEmitter(native)` (that creates a disconnected emitter and remote
 * next/pause/play never reach JS).
 *
 * On binaries without the module linked, calls no-op so OTA JS stays safe.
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

type EmitterLike = {
  addListener: (
    event: string,
    listener: (event: Record<string, unknown>) => void,
  ) => { remove: () => void };
};

type NativeShape = {
  updateNowPlaying?: (payload: NowPlayingPayload) => Promise<void> | void;
  updatePlaybackState?: (isPlaying: boolean, positionMs: number) => Promise<void> | void;
  clearNowPlaying?: () => Promise<void> | void;
  addListener?: EmitterLike["addListener"];
  __expo_module_name__?: string;
};

let native: NativeShape | null = null;
let loadAttempted = false;

function loadNativeBridge(): NativeShape | null {
  if (native) return native;
  if (loadAttempted && native) return native;
  loadAttempted = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoModules = require("expo-modules-core") as {
      requireNativeModule?: (name: string) => NativeShape;
      requireOptionalNativeModule?: (name: string) => NativeShape | null;
      NativeModulesProxy?: Record<string, NativeShape | undefined>;
      LegacyEventEmitter?: new (mod: NativeShape) => EmitterLike;
    };

    if (typeof expoModules.requireOptionalNativeModule === "function") {
      native = expoModules.requireOptionalNativeModule("FlexaMusicNowPlaying");
    } else if (typeof expoModules.requireNativeModule === "function") {
      try {
        native = expoModules.requireNativeModule("FlexaMusicNowPlaying");
      } catch {
        native = null;
      }
    }
    if (!native) {
      native = expoModules.NativeModulesProxy?.FlexaMusicNowPlaying ?? null;
    }
  } catch {
    native = (NativeModules as Record<string, NativeShape | undefined>).FlexaMusicNowPlaying ?? null;
  }
  return native;
}

/** Resolve an emitter that actually receives native `sendEvent` traffic. */
function resolveEmitter(mod: NativeShape | null): EmitterLike | null {
  if (!mod) return null;
  // Expo SDK 52+: the module object itself is the EventEmitter.
  if (typeof mod.addListener === "function") {
    return mod as EmitterLike;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoModules = require("expo-modules-core") as {
      LegacyEventEmitter?: new (mod: NativeShape) => EmitterLike;
    };
    if (typeof expoModules.LegacyEventEmitter === "function") {
      return new expoModules.LegacyEventEmitter(mod);
    }
  } catch {
    /* */
  }
  return null;
}

loadNativeBridge();

export function isNowPlayingNativeAvailable(): boolean {
  const mod = loadNativeBridge();
  return typeof mod?.updateNowPlaying === "function";
}

export async function updateNowPlaying(payload: NowPlayingPayload): Promise<void> {
  const mod = loadNativeBridge();
  if (!mod?.updateNowPlaying) return;
  try {
    await mod.updateNowPlaying(payload);
  } catch {
    /* non-fatal — never break AV playback */
  }
}

export async function updatePlaybackState(isPlaying: boolean, positionMs: number): Promise<void> {
  const mod = loadNativeBridge();
  if (!mod?.updatePlaybackState) return;
  try {
    await mod.updatePlaybackState(isPlaying, positionMs);
  } catch {
    /* */
  }
}

export async function clearNowPlaying(): Promise<void> {
  const mod = loadNativeBridge();
  if (!mod?.clearNowPlaying) return;
  try {
    await mod.clearNowPlaying();
  } catch {
    /* */
  }
}

function parseRemoteEvent(event: Record<string, unknown> | null | undefined): RemoteCommand | null {
  if (!event || typeof event !== "object") return null;
  // Some bridges nest payload under `body` / `payload`.
  const raw =
    (event.type != null ? event : null) ||
    (typeof event.body === "object" && event.body ? (event.body as Record<string, unknown>) : null) ||
    (typeof event.payload === "object" && event.payload
      ? (event.payload as Record<string, unknown>)
      : null);
  if (!raw) return null;
  const type = String(raw.type || "").toLowerCase();
  if (type === "play") return { type: "play" };
  if (type === "pause") return { type: "pause" };
  if (type === "next" || type === "skiptonext" || type === "skip_to_next") return { type: "next" };
  if (type === "previous" || type === "skiptoprevious" || type === "skip_to_previous") {
    return { type: "previous" };
  }
  if (type === "stop") return { type: "stop" };
  if (type === "seek") {
    return { type: "seek", positionMs: Math.max(0, Number(raw.positionMs) || 0) };
  }
  return null;
}

export function subscribeRemoteCommands(listener: (cmd: RemoteCommand) => void): () => void {
  const mod = loadNativeBridge();
  const emitter = resolveEmitter(mod);
  if (!emitter?.addListener) return () => undefined;

  const sub = emitter.addListener("onRemoteCommand", (event) => {
    const cmd = parseRemoteEvent(event);
    if (cmd) listener(cmd);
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
  const mod = loadNativeBridge();
  const hasEmitter = typeof mod?.addListener === "function";
  return hasEmitter ? `active:${Platform.OS}` : `active-no-emitter:${Platform.OS}`;
}
