/**
 * JS bridge for Flexa Music Now Playing / MediaSession.
 *
 * On current binaries without the native module linked, all calls no-op so
 * OTA JS can ship safely. After the next consolidated iOS/Android build that
 * includes this Expo module, Control Center / Lock Screen / Media notifications
 * receive metadata and remote commands.
 */
import { NativeModulesProxy, EventEmitter, requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

export type NowPlayingPayload = {
  title: string;
  artist: string;
  album?: string | null;
  artworkUrl?: string | null;
  durationMs?: number;
  positionMs?: number;
  isPlaying?: boolean;
};

export type RemoteCommand =
  | { type: "play" }
  | { type: "pause" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "seek"; positionMs: number }
  | { type: "stop" };

type NativeShape = {
  updateNowPlaying: (payload: NowPlayingPayload) => Promise<void> | void;
  updatePlaybackState: (isPlaying: boolean, positionMs: number) => Promise<void> | void;
  clearNowPlaying: () => Promise<void> | void;
};

let native: NativeShape | null = null;
let emitter: EventEmitter | null = null;

try {
  native = requireNativeModule<NativeShape>("FlexaMusicNowPlaying");
  emitter = new EventEmitter(native as any);
} catch {
  // Module absent until next native binary — keep JS player functional.
  native = (NativeModulesProxy.FlexaMusicNowPlaying as NativeShape | undefined) ?? null;
}

export function isNowPlayingNativeAvailable(): boolean {
  return !!native?.updateNowPlaying;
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
  if (!emitter) return () => undefined;
  const sub = emitter.addListener("onRemoteCommand", (event: any) => {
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
