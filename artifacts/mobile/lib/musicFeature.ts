import { bindMusicAccess } from "./nativePath";
import { AppState } from "react-native";
import { getApiBase } from "./api";
import { useEffect, useSyncExternalStore } from "react";

let enabled: boolean | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export const musicEnabled = () => enabled === true;
bindMusicAccess(musicEnabled);
export const useMusicEnabled = () =>
  useSyncExternalStore(subscribe, musicEnabled, () => false);
export const useMusicStatus = () =>
  useSyncExternalStore(
    subscribe,
    () => enabled,
    () => undefined,
  );

// Only the application root polls. Never persist a positive grant across launches.
export function useMusicConfiguration() {
  useEffect(() => {
    let pending: AbortController | undefined;
    const refresh = async () => {
      pending?.abort();
      const controller = (pending = new AbortController());
      const timeout = setTimeout(() => controller.abort(), 8000);
      let next = false;
      try {
        const response = await fetch(getApiBase() + "/features/music", {
          signal: controller.signal,
          cache: "no-store",
        });
        next =
          response.ok && (await response.json()).FLEXA_MUSIC_ENABLED === true;
      } catch {
        /* network and parsing failures revoke access */
      } finally {
        clearTimeout(timeout);
      }
      if (pending !== controller) return;
      enabled = next && !controller.signal.aborted;
      listeners.forEach((listener) => listener());
    };
    void refresh();
    const timer = setInterval(refresh, 30000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      clearInterval(timer);
      pending?.abort();
      pending = undefined;
      subscription.remove();
    };
  }, []);
  return useMusicEnabled();
}
