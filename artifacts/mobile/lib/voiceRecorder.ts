/**
 * Chat voice notes — expo-av recording + permission helpers (iOS + Android).
 */
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import { Platform } from "react-native";

export type VoiceRecordingResult = {
  uri: string;
  durationMs: number;
  contentType: string;
  fileName: string;
};

let activeRecording: Audio.Recording | null = null;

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

  const granted = await ensureMicPermission();
  if (!granted) {
    throw new Error(
      Platform.OS === "ios"
        ? "Microphone permission is required for voice messages. Enable it in Settings → Flexa Market."
        : "Microphone permission is required for voice messages.",
    );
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
  await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
  await recording.startAsync();
  activeRecording = recording;
}

export async function stopVoiceRecording(): Promise<VoiceRecordingResult | null> {
  const recording = activeRecording;
  activeRecording = null;
  if (!recording) return null;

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

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
    staysActiveInBackground: true,
    interruptionModeIOS: InterruptionModeIOS.DuckOthers,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  });

  const uri = recording.getURI();
  if (!uri) return null;

  const durationMs = status && "durationMillis" in status ? Number(status.durationMillis || 0) : 0;
  const isIos = Platform.OS === "ios";
  return {
    uri,
    durationMs,
    contentType: isIos ? "audio/m4a" : "audio/m4a",
    fileName: `voice-${Date.now()}.m4a`,
  };
}

export async function cancelVoiceRecording(): Promise<void> {
  const recording = activeRecording;
  activeRecording = null;
  if (!recording) return;
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    /* ignore */
  }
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
