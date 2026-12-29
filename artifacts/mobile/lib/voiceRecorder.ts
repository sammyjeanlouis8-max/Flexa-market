/**
 * Chat voice notes — expo-av recording + live metering (iOS + Android).
 * Uses HIGH_QUALITY (AAC/M4A) which Wasabi + put-proxy already accept as audio/mp4.
 */
import { Audio, InterruptionModeAndroid, InterruptionModeIOS, type AVPlaybackStatus } from "expo-av";
import { Platform } from "react-native";
import { musicEnabled } from "./musicFeature";
import { beginOtaBusy, endOtaBusy } from "./otaBusyGate";

export type VoiceRecordingResult = {
  uri: string;
  durationMs: number;
  contentType: string;
  fileName: string;
  /** Normalized waveform samples 0..1 captured during recording. */
  waveform: number[];
};

export type VoiceMeterSample = {
  metering: number;
  durationMs: number;
};

let activeRecording: Audio.Recording | null = null;
let meterSamples: number[] = [];
let meterListener: ((sample: VoiceMeterSample) => void) | null = null;

/** Convert expo-av dB metering (-160..0) into a 0..1 bar height. */
export function normalizeMetering(db: number): number {
  if (!Number.isFinite(db)) return 0.08;
  const clamped = Math.max(-50, Math.min(0, db));
  return Math.max(0.08, Math.min(1, (clamped + 50) / 50));
}

export function setVoiceMeterListener(listener: ((sample: VoiceMeterSample) => void) | null) {
  meterListener = listener;
}

export async function ensureMicPermission(): Promise<boolean> {
  const current = await Audio.getPermissionsAsync();
  if (current.granted) return true;
  const next = await Audio.requestPermissionsAsync();
  return next.granted;
}

/** True only when the mic is already allowed; otherwise asks once and returns false. */
export async function checkMicPermissionForHold(): Promise<"granted" | "asked" | "denied"> {
  const current = await Audio.getPermissionsAsync();
  if (current.granted) return "granted";
  if (!current.canAskAgain) return "denied";
  const next = await Audio.requestPermissionsAsync();
  return next.granted ? "asked" : "denied";
}

export function micPermissionMessage(): string {
  return Platform.OS === "ios"
    ? "Microphone permission is required for voice messages. Enable it in Settings → Flexa Market."
    : "Microphone permission is required for voice messages.";
}

/** Leave the iOS record session so playback uses the loudspeaker. */
export async function restorePlaybackSession(reason: string): Promise<void> {
  if (musicEnabled()) {
    try {
      const { applyMusicAudioSession, resumeAfterInterruption } = await import("@/lib/musicPlayer");
      await applyMusicAudioSession();
      await resumeAfterInterruption(reason);
      return;
    } catch {
      /* fall through to the plain playback session */
    }
  }
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
    staysActiveInBackground: false,
    interruptionModeIOS: InterruptionModeIOS.DuckOthers,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  }).catch(() => {});
}

export async function startVoiceRecording(): Promise<void> {
  if (activeRecording) {
    try {
      await activeRecording.stopAndUnloadAsync();
    } catch {
      /* ignore */
    }
    activeRecording = null;
  }
  meterSamples = [];

  const granted = await ensureMicPermission();
  if (!granted) {
    throw new Error(
      Platform.OS === "ios"
        ? "Microphone permission is required for voice messages. Enable it in Settings → Flexa Market."
        : "Microphone permission is required for voice messages.",
    );
  }

  // Soft-pause Flexa Music (keep queue + position + resume latch) before mic focus.
  try {
    const { pauseForInterruption } = await import("./musicPlayer");
    await pauseForInterruption("voice-recording");
  } catch {
    /* music module optional during early boot */
  }

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
    staysActiveInBackground: false,
    interruptionModeIOS: InterruptionModeIOS.DoNotMix,
    interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  });

  const recording = new Audio.Recording();
  try {
    await recording.prepareToRecordAsync({
      ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    });
  } catch (e) {
    await restorePlaybackSession("voice-recording-error");
    throw e;
  }
  recording.setProgressUpdateInterval(80);
  recording.setOnRecordingStatusUpdate((status) => {
    if (!status.isRecording) return;
    const metering = typeof status.metering === "number" ? status.metering : -42;
    const level = normalizeMetering(metering);
    meterSamples.push(level);
    if (meterSamples.length > 240) meterSamples.shift();
    meterListener?.({
      metering: level,
      durationMs: Number(status.durationMillis || 0),
    });
  });
  try {
    await recording.startAsync();
  } catch (e) {
    await recording.stopAndUnloadAsync().catch(() => {});
    await restorePlaybackSession("voice-recording-error");
    throw e;
  }
  activeRecording = recording;
  beginOtaBusy("voice_recording");
}

export function getLiveWaveform(barCount = 28): number[] {
  if (meterSamples.length === 0) return Array.from({ length: barCount }, () => 0.12);
  const step = Math.max(1, Math.floor(meterSamples.length / barCount));
  const out: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const idx = Math.min(meterSamples.length - 1, i * step);
    out.push(meterSamples[idx] ?? 0.12);
  }
  return out;
}

export async function stopVoiceRecording(): Promise<VoiceRecordingResult | null> {
  const recording = activeRecording;
  activeRecording = null;
  if (!recording) {
    endOtaBusy("voice_recording");
    return null;
  }
  endOtaBusy("voice_recording");

  let status: Audio.RecordingStatus | null = null;
  try {
    status = await recording.getStatusAsync();
  } catch {
    /* continue */
  }

  try {
    await recording.stopAndUnloadAsync();
  } catch {
    /* already stopped */
  }

  // Restore music-compatible background session and auto-resume if eligible.
  await restorePlaybackSession("voice-recording-end");

  const uri = recording.getURI();
  if (!uri) return null;

  const durationMs = status && "durationMillis" in status ? Number(status.durationMillis || 0) : 0;
  const waveform = meterSamples.length
    ? [...meterSamples]
    : Array.from({ length: 32 }, () => 0.2);
  meterSamples = [];
  meterListener = null;

  // Always use audio/mp4 for Wasabi token + PUT Content-Type parity (iOS m4a / Android aac).
  return {
    uri,
    durationMs,
    contentType: "audio/mp4",
    fileName: `voice-${Date.now()}.m4a`,
    waveform,
  };
}

export async function pauseVoiceRecording(): Promise<boolean> {
  const recording = activeRecording;
  if (!recording) return false;
  try {
    await recording.pauseAsync();
    return true;
  } catch {
    return false;
  }
}

export async function resumeVoiceRecording(): Promise<boolean> {
  const recording = activeRecording;
  if (!recording) return false;
  try {
    await recording.startAsync();
    return true;
  } catch {
    return false;
  }
}

export async function probeVoiceDurationMs(uri: string): Promise<number> {
  if (!uri) return 0;
  const sound = new Audio.Sound();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  let done = false;
  try {
    const probe = new Promise<number>((resolve) => {
      timer = setTimeout(() => resolve(0), 8000);
      const read = (status: AVPlaybackStatus) => {
        if (!status.isLoaded) {
          if ("error" in status && status.error) resolve(0);
          return;
        }
        const ms = Number(status.durationMillis || 0);
        if (Number.isFinite(ms) && ms > 0) resolve(ms);
      };
      sound.setOnPlaybackStatusUpdate(read);
      sound
        .loadAsync({ uri }, { shouldPlay: false, progressUpdateIntervalMillis: 250 }, false)
        .then((status) => {
          if (done) {
            void sound.unloadAsync().catch(() => {});
            return;
          }
          read(status);
          poll = setInterval(() => void sound.getStatusAsync().then(read).catch(() => {}), 150);
        })
        .catch(() => resolve(0));
    });
    return await probe;
  } finally {
    done = true;
    if (timer) clearTimeout(timer);
    if (poll) clearInterval(poll);
    sound.setOnPlaybackStatusUpdate(null);
    void sound.unloadAsync().catch(() => {});
  }
}

export async function cancelVoiceRecording(): Promise<void> {
  const recording = activeRecording;
  activeRecording = null;
  meterSamples = [];
  meterListener = null;
  endOtaBusy("voice_recording");
  if (!recording) return;
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    /* ignore */
  }
  await restorePlaybackSession("voice-recording-cancel");
}

export function isVoiceRecordingActive(): boolean {
  return activeRecording != null;
}
