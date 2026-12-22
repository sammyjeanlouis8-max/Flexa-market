/**
 * Session-token storage.
 *
 * Prefers the OS keychain/keystore (expo-secure-store). Falls back to
 * AsyncStorage when the native module is not in the installed binary
 * (older builds, web) so an OTA update can never crash on import.
 * Tokens previously saved in AsyncStorage are migrated on first read.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

type SecureStoreModule = {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
};

let cached: SecureStoreModule | null | undefined;

function secureStore(): SecureStoreModule | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("expo-secure-store") as SecureStoreModule;
    cached = typeof mod?.getItemAsync === "function" ? mod : null;
  } catch {
    cached = null;
  }
  return cached;
}

/** SecureStore keys allow only [A-Za-z0-9._-]. */
function secureKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, "_");
}

export async function getStoredToken(key: string): Promise<string | null> {
  const store = secureStore();
  if (store) {
    try {
      const value = await store.getItemAsync(secureKey(key));
      if (value) return value;
    } catch {
      /* keychain unavailable — fall through to legacy storage */
    }
  }
  const legacy = await AsyncStorage.getItem(key);
  if (legacy && store) {
    try {
      await store.setItemAsync(secureKey(key), legacy);
      await AsyncStorage.removeItem(key);
    } catch {
      /* keep the legacy copy if migration fails; user stays signed in */
    }
  }
  return legacy;
}

export async function setStoredToken(key: string, value: string): Promise<void> {
  const store = secureStore();
  if (store) {
    try {
      await store.setItemAsync(secureKey(key), value);
      await AsyncStorage.removeItem(key);
      return;
    } catch {
      /* fall back below */
    }
  }
  await AsyncStorage.setItem(key, value);
}

export async function clearStoredToken(key: string): Promise<void> {
  const store = secureStore();
  if (store) {
    try {
      await store.deleteItemAsync(secureKey(key));
    } catch {
      /* ignore */
    }
  }
  await AsyncStorage.removeItem(key);
}
