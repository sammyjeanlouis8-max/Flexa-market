import { Audio } from "expo-av";
import { isVoiceRecordingActive } from "./voiceRecorder";

// One metadata decoder at a time. Never keep a Sound alive just to show duration.
const cache = new Map<string, number>();
const pending = new Map<string, Promise<number>>();
let queue: Promise<unknown> = Promise.resolve();

export function getVoiceDuration(uri: string): Promise<number> {
  const known = cache.get(uri);
  if (known) return Promise.resolve(known);
  const existing = pending.get(uri);
  if (existing) return existing;
  const task = queue.then(async () => {
    if (isVoiceRecordingActive()) return 0;
    const sound = new Audio.Sound();
    try {
      const status = await sound.loadAsync({ uri }, { shouldPlay: false });
      const ms = status.isLoaded ? status.durationMillis || 0 : 0;
      if (Number.isFinite(ms) && ms > 0) {
        cache.set(uri, ms);
        if (cache.size > 200) cache.delete(cache.keys().next().value!);
        return ms;
      }
      return 0;
    } catch {
      return 0;
    } finally {
      await sound.unloadAsync().catch(() => {});
    }
  });
  queue = task.catch(() => {});
  pending.set(uri, task);
  void task.finally(() => pending.delete(uri));
  return task;
}
