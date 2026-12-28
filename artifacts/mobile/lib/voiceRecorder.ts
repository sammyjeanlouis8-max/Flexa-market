/**
 * Chat voice notes — expo-av recording + live metering (iOS + Android).
 * Uses HIGH_QUALITY (AAC/M4A) which Wasabi + put-proxy already accept as audio/mp4.
 */
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import { Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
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
let starting = false;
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
  starting = true;
  try {
    await recording.prepareToRecordAsync({
      ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
      isMeteringEnabled: true,
    });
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
    await recording.startAsync();
    activeRecording = recording;
    beginOtaBusy("voice_recording");
  } catch (error) {
    await recording.stopAndUnloadAsync().catch(() => {});
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => {});
    throw error;
  } finally { starting = false; }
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

export async function pauseVoiceRecording(): Promise<number> {
  if (!activeRecording) return 0;
  const status = await activeRecording.pauseAsync();
  return status.durationMillis || 0;
}

export async function resumeVoiceRecording(): Promise<void> {
  if (activeRecording) await activeRecording.startAsync();
}

export async function discardVoiceFile(uri?: string | null): Promise<void> {
  if (uri?.startsWith("file://")) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

export async function stopVoiceRecording(): Promise<VoiceRecordingResult | null> {
  const recording = activeRecording;
  activeRecording = null;
  if (!recording) {
    endOtaBusy("voice_recording");
    return null;
  }

  let status: Audio.RecordingStatus | null = null;
  try {
    status = await recording.getStatusAsync();
  } catch {
    /* continue */
  }

  const beforeStop = status?.durationMillis || 0;
  try {
    status = await recording.stopAndUnloadAsync();
  } catch {
    status = null;
  }

  // Restore music-compatible background session and auto-resume if eligible.
  try {
    const { applyMusicAudioSession, resumeAfterInterruption } = await import("@/lib/musicPlayer");
    await applyMusicAudioSession();
    await resumeAfterInterruption("voice-recording-end");
  } catch {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      interruptionModeIOS: InterruptionModeIOS.DuckOthers,
      interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});
  }

  const uri = recording.getURI();
  endOtaBusy("voice_recording");
  if (!uri || !status) { await discardVoiceFile(uri); return null; }

  const durationMs = Math.max(beforeStop, Number(status.durationMillis || 0));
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
  await discardVoiceFile(recording.getURI());
  try {
    const { applyMusicAudioSession, resumeAfterInterruption } = await import("@/lib/musicPlayer");
    await applyMusicAudioSession();
    await resumeAfterInterruption("voice-recording-cancel");
  } catch {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      staysActiveInBackground: true,
      interruptionModeIOS: InterruptionModeIOS.DuckOthers,
      interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    }).catch(() => {});
  }
}

export function isVoiceRecordingActive(): boolean {
  return starting || activeRecording != null;
}
