/**
 * Offline detection without a native module, so it can ship as an OTA.
 * fetch() fails with "Network request failed" when there is no connection, and any answer means we are online.
 */
type Listener = (offline: boolean) => void;
let offline = false;
let failures = 0;
const listeners = new Set<Listener>();

function set(next: boolean) {
  if (next === offline) return;
  offline = next;
  listeners.forEach((l) => l(next));
}

export function noteFetchSuccess() {
  failures = 0;
  set(false);
}

/** Two failures in a row: one alone can be a single dead host. */
export function noteFetchError(error: unknown) {
  if (!/network request failed/i.test(error instanceof Error ? error.message : "")) return;
  failures += 1;
  if (failures >= 2) set(true);
}

export function subscribeOffline(listener: Listener): () => void {
  listeners.add(listener);
  listener(offline);
  return () => { listeners.delete(listener); };
}

let installed = false;
export function installNetworkStatus(target: { fetch: typeof fetch } = globalThis) {
  if (installed) return;
  installed = true;
  const original = target.fetch;
  target.fetch = (async (...args: Parameters<typeof fetch>) => {
    try {
      const response = await original(...args);
      noteFetchSuccess();
      return response;
    } catch (error) {
      noteFetchError(error);
      throw error;
    }
  }) as typeof fetch;
}
