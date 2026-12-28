/**
 * Session + durable prefs for OTA UX (dismissals, success toast).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const APPLIED_TOAST_KEY = "fm_ota_pending_success_toast";
const LAST_APPLIED_ID_KEY = "fm_ota_last_applied_update_id";

/** In-memory: update IDs dismissed with "Not now" this session. */
const sessionDismissed = new Set<string>();

export function dismissOtaPromptForSession(updateKey: string): void {
  if (updateKey) sessionDismissed.add(updateKey);
}

export function wasOtaPromptDismissedThisSession(updateKey: string): boolean {
  return !!updateKey && sessionDismissed.has(updateKey);
}

export async function markOtaAppliedForSuccessToast(updateId: string | null): Promise<void> {
  try {
    await AsyncStorage.setItem(APPLIED_TOAST_KEY, "1");
    if (updateId) await AsyncStorage.setItem(LAST_APPLIED_ID_KEY, updateId);
  } catch {
    /* ignore */
  }
}

export async function consumeOtaSuccessToastFlag(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(APPLIED_TOAST_KEY);
    if (v !== "1") return false;
    await AsyncStorage.removeItem(APPLIED_TOAST_KEY);
    return true;
  } catch {
    return false;
  }
}

export function otaUpdateKeyFromManifest(manifest: unknown, fallback = "pending"): string {
  if (!manifest || typeof manifest !== "object") return fallback;
  const m = manifest as Record<string, unknown>;
  const id = m.id ?? m.updateId ?? (m.extra as Record<string, unknown> | undefined)?.expoClient;
  if (typeof id === "string" && id.trim()) return id.trim();
  const created = m.createdAt ?? m.created;
  if (typeof created === "string") return created;
  return fallback;
}

/** Only return verified release notes from the update manifest — never invent claims. */
export function extractVerifiedReleaseNotes(manifest: unknown): string | null {
  if (!manifest || typeof manifest !== "object") return null;
  const m = manifest as Record<string, unknown>;
  const candidates = [
    m.message,
    (m.metadata as Record<string, unknown> | undefined)?.message,
    (m.extra as Record<string, unknown> | undefined)?.message,
  ];
  for (const c of candidates) {
    if (typeof c === "string") {
      const t = c.trim();
      if (t.length >= 3 && t.length <= 280) return t;
    }
  }
  return null;
}
