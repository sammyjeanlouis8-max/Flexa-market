/**
 * Only SecureStore may persist a new session token. AsyncStorage holds a
 * non-secret restore flag and may contain a legacy JWT until first migration.
 * AuthContext keeps a session in memory if native storage is unavailable.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

type SecureStoreModule = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

function secureStore(): SecureStoreModule | null {
  try {
    // Older native builds may not include this module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-secure-store") as SecureStoreModule;
    return typeof mod?.getItemAsync === "function" ? mod : null;
  } catch {
    return null;
  }
}

// Serialize migration, login and logout so a late write cannot undo a logout.
let pending: Promise<void> = Promise.resolve();
function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation);
  pending = result.then(() => undefined, () => undefined);
  return result;
}

const flagKey = (key: string) => key + ".secure-session-v1";
const secureKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, "_");

async function replaceToken(key: string, token: string | null): Promise<void> {
  const store = secureStore();
  const target = secureKey(key);
  // Disable restoration BEFORE touching the native entry. Even if a keychain
  // delete fails, the previous credential must not be loaded on next launch.
  try {
    await AsyncStorage.setItem(flagKey(key), "blocked");
  } catch {
    // Some storage failures (such as a full disk) still permit deletion.
    // Remove the legacy token before removing the flag that guards it.
    const [legacy, native] = await Promise.allSettled([
      AsyncStorage.removeItem(key),
      store?.deleteItemAsync(target),
    ]);
    if (legacy.status === "rejected") throw legacy.reason;
    if (!store || native.status === "rejected") await AsyncStorage.removeItem(flagKey(key));
    return;
  }

  await AsyncStorage.removeItem(key).catch(() => {
    // A blocked or active flag always prevents reading the legacy entry.
  });
  if (!store) return;

  if (token !== null) {
    try {
      await store.setItemAsync(target, token);
      await AsyncStorage.setItem(flagKey(key), "active");
      return;
    } catch {
      // Leave restoration blocked. The live token stays in AuthContext only.
    }
  }
  try {
    await store.deleteItemAsync(target);
  } catch {
    // Restoration was already disabled. Never fall back to a legacy JWT.
  }
}

export function getStoredToken(key: string): Promise<string | null> {
  return serialize(async () => {
    const state = await AsyncStorage.getItem(flagKey(key));
    if (state === "active") {
      const store = secureStore();
      if (!store) return null;
      try {
        return await store.getItemAsync(secureKey(key));
      } catch {
        return null;
      }
    }
    if (state !== null) return null;
    // A missing flag is the only state eligible for one-time legacy migration.
    // Never restore an unmarked Keychain entry after an iOS reinstall.
    const legacy = await AsyncStorage.getItem(key);
    if (legacy) await replaceToken(key, legacy);
    return legacy;
  });
}

export function setStoredToken(key: string, value: string): Promise<void> {
  return serialize(() => replaceToken(key, value));
}

export function clearStoredToken(key: string): Promise<void> {
  return serialize(() => replaceToken(key, null));
}
