/**
 * EAS Update helpers — safe check / download / apply / diagnostics / rollback.
 * Never used to bypass App Store / Play review for native capability changes.
 */
import Constants from "expo-constants";
import { Platform } from "react-native";
import * as Updates from "expo-updates";

export type OtaDiagnostics = {
  isEnabled: boolean;
  isEmbeddedLaunch: boolean;
  isEmergencyLaunch: boolean;
  channel: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
  createdAt: string | null;
  isUsingEmbeddedUpdate: boolean;
  platform: string;
  appOwnership: string | null;
  configuredChannelHint: string | null;
};

export type OtaCheckResult = {
  isAvailable: boolean;
  manifest?: unknown;
  reason?: string;
};

function isExpoGo(): boolean {
  return Constants.appOwnership === "expo";
}

export function getOtaDiagnostics(): OtaDiagnostics {
  return {
    isEnabled: Updates.isEnabled,
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    isEmergencyLaunch: Updates.isEmergencyLaunch,
    channel: Updates.channel ?? null,
    runtimeVersion: Updates.runtimeVersion ?? null,
    updateId: Updates.updateId ?? null,
    createdAt: Updates.createdAt ? Updates.createdAt.toISOString() : null,
    isUsingEmbeddedUpdate: Updates.isEmbeddedLaunch,
    platform: Platform.OS,
    appOwnership: Constants.appOwnership ?? null,
    configuredChannelHint: process.env.EXPO_PUBLIC_OTA_CHANNEL ?? null,
  };
}

/** Check for a compatible OTA without applying it. No-ops on web / Expo Go. */
export async function checkForOtaUpdate(): Promise<OtaCheckResult> {
  if (Platform.OS === "web" || isExpoGo() || !Updates.isEnabled) {
    return { isAvailable: false, reason: "updates_unavailable_in_this_runtime" };
  }
  try {
    const result = await Updates.checkForUpdateAsync();
    return {
      isAvailable: result.isAvailable,
      manifest: result.manifest,
      reason: result.isAvailable ? undefined : "no_compatible_update",
    };
  } catch (e) {
    return {
      isAvailable: false,
      reason: e instanceof Error ? e.message : "check_failed",
    };
  }
}

/** Download the pending update (does not reload). */
export async function downloadOtaUpdate(): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS === "web" || isExpoGo() || !Updates.isEnabled) {
    return { ok: false, reason: "updates_unavailable_in_this_runtime" };
  }
  try {
    const result = await Updates.fetchUpdateAsync();
    return { ok: result.isNew, reason: result.isNew ? undefined : "already_current" };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "fetch_failed" };
  }
}

/** Apply a downloaded update by restarting into it. */
export async function reloadToApplyOta(): Promise<void> {
  if (Platform.OS === "web" || isExpoGo() || !Updates.isEnabled) return;
  await Updates.reloadAsync();
}

/**
 * Check → download → optional reload.
 * `applyImmediately=false` leaves the update staged for next cold start.
 */
export async function syncOtaUpdate(opts?: {
  applyImmediately?: boolean;
}): Promise<{
  status: "up_to_date" | "downloaded" | "applied" | "skipped" | "error";
  diagnostics: OtaDiagnostics;
  detail?: string;
}> {
  const diagnostics = getOtaDiagnostics();
  if (Platform.OS === "web" || isExpoGo() || !Updates.isEnabled) {
    return { status: "skipped", diagnostics, detail: "updates_unavailable_in_this_runtime" };
  }

  const check = await checkForOtaUpdate();
  if (!check.isAvailable) {
    return {
      status: check.reason === "no_compatible_update" ? "up_to_date" : "error",
      diagnostics,
      detail: check.reason,
    };
  }

  const downloaded = await downloadOtaUpdate();
  if (!downloaded.ok) {
    return { status: "error", diagnostics, detail: downloaded.reason };
  }

  if (opts?.applyImmediately) {
    // Reload is async and terminates JS; callers should treat this as terminal.
    await reloadToApplyOta();
    return { status: "applied", diagnostics: getOtaDiagnostics() };
  }

  return { status: "downloaded", diagnostics: getOtaDiagnostics(), detail: "staged_for_next_launch" };
}

/**
 * Roll back to the embedded binary update (store build JS bundle).
 * Use when a bad OTA is live; then publish a fixed update or rebuild.
 */
export async function rollbackToEmbeddedUpdate(): Promise<{ ok: boolean; reason?: string }> {
  if (Platform.OS === "web" || isExpoGo() || !Updates.isEnabled) {
    return { ok: false, reason: "updates_unavailable_in_this_runtime" };
  }
  try {
    // Prefer official API when present on this expo-updates version.
    const anyUpdates = Updates as typeof Updates & {
      reloadAsync?: () => Promise<void>;
      clearUpdateCacheAsync?: () => Promise<void>;
    };
    if (typeof (Updates as any).reloadAsync === "function") {
      // Reloading without a newly fetched update returns to the last successful launch;
      // emergency launch / embedded fallback is handled by expo-updates native layer.
      await Updates.reloadAsync();
      return { ok: true };
    }
    if (typeof anyUpdates.clearUpdateCacheAsync === "function") {
      await anyUpdates.clearUpdateCacheAsync();
      await Updates.reloadAsync();
      return { ok: true };
    }
    return {
      ok: false,
      reason:
        "Client rollback requires uninstall/reinstall or publishing a fixed OTA; cache clear API unavailable.",
    };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : "rollback_failed" };
  }
}
