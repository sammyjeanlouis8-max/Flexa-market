/**
 * Boots EAS Update sync on native release builds.
 * Retries on every foreground. Auto-applies when safe (no tap required).
 * Premium modal shows progress; "Not now" only skips the current update for this session.
 */
import { usePathname } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type NativeEventSubscription, Platform } from "react-native";
import { OtaSuccessToast } from "@/components/ota/OtaSuccessToast";
import { OtaUpdateModal, type OtaModalPhase } from "@/components/ota/OtaUpdateModal";
import { useLanguage } from "@/context/LanguageContext";
import {
  isOtaBusy,
  isOtaUnsafePathname,
  subscribeOtaBusy,
} from "@/lib/otaBusyGate";
import {
  consumeOtaSuccessToastFlag,
  dismissOtaPromptForSession,
  extractVerifiedReleaseNotes,
  markOtaAppliedForSuccessToast,
  otaUpdateKeyFromManifest,
  wasOtaPromptDismissedThisSession,
} from "@/lib/otaSessionPrefs";
import {
  checkForOtaUpdate,
  downloadOtaUpdate,
  getOtaDiagnostics,
  reloadToApplyOta,
} from "@/lib/otaUpdates";
import { getPlayerState } from "@/lib/musicPlayer";

export function OtaUpdateBootstrap() {
  const { t } = useLanguage();
  const pathname = usePathname();
  const applyingRef = useRef(false);
  const pendingKey = useRef<string>("pending");
  const downloadedRef = useRef(false);
  const inFlightRef = useRef(false);
  const waitingCleanup = useRef<(() => void) | null>(null);
  const [visible, setVisible] = useState(false);
  const [phase, setPhase] = useState<OtaModalPhase>("ready");
  const [releaseNotes, setReleaseNotes] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [busyTick, setBusyTick] = useState(0);

  useEffect(() => subscribeOtaBusy(() => setBusyTick((n) => n + 1)), []);

  useEffect(() => {
    void consumeOtaSuccessToastFlag().then((show) => {
      if (show) setShowSuccessToast(true);
    });
  }, []);

  const isUnsafe = useCallback(() => {
    if (isOtaBusy()) return true;
    if (isOtaUnsafePathname(pathname)) return true;
    try {
      if (getPlayerState().isPlaying) return true;
    } catch {
      /* ignore */
    }
    return false;
  }, [pathname, busyTick]);

  const clearWaiting = useCallback(() => {
    waitingCleanup.current?.();
    waitingCleanup.current = null;
  }, []);

  const applyNow = useCallback(async () => {
    if (applyingRef.current) return;
    if (wasOtaPromptDismissedThisSession(pendingKey.current)) return;
    if (isUnsafe()) return;

    applyingRef.current = true;
    clearWaiting();
    setApplying(true);
    setVisible(true);
    setPhase("preparing");
    setErrorMessage(null);

    try {
      const check = await checkForOtaUpdate();
      if (check.isAvailable) {
        const downloaded = await downloadOtaUpdate();
        if (!downloaded.ok && downloaded.reason !== "already_current") {
          throw new Error(downloaded.reason || "download_failed");
        }
      }
      await markOtaAppliedForSuccessToast(
        getOtaDiagnostics().updateId || pendingKey.current,
      );
      // Auto-apply — no Update now tap required.
      await reloadToApplyOta();
    } catch (e) {
      applyingRef.current = false;
      setApplying(false);
      setPhase("error");
      setErrorMessage(e instanceof Error ? e.message : "update_failed");
    }
  }, [clearWaiting, isUnsafe]);

  const presentWhenSafe = useCallback(() => {
    if (wasOtaPromptDismissedThisSession(pendingKey.current)) return;
    if (applyingRef.current) return;
    if (!downloadedRef.current) return;

    const tryApply = () => {
      if (wasOtaPromptDismissedThisSession(pendingKey.current)) return false;
      if (applyingRef.current) return false;
      if (isUnsafe()) return false;
      if (AppState.currentState !== "active") return false;
      setPhase("preparing");
      setErrorMessage(null);
      setVisible(true);
      void applyNow();
      return true;
    };

    if (tryApply()) return;
    if (waitingCleanup.current) return;

    const unsubBusy = subscribeOtaBusy(() => {
      if (tryApply()) clearWaiting();
    });
    const appSub: NativeEventSubscription = AppState.addEventListener(
      "change",
      (state) => {
        if (state === "active" && tryApply()) clearWaiting();
      },
    );
    waitingCleanup.current = () => {
      unsubBusy();
      appSub.remove();
    };
  }, [applyNow, clearWaiting, isUnsafe]);

  const syncOnce = useCallback(async () => {
    if (Platform.OS === "web") return;
    const diag = getOtaDiagnostics();
    if (__DEV__ || !diag.isEnabled) return;
    if (inFlightRef.current || applyingRef.current) return;

    inFlightRef.current = true;
    try {
      const check = await checkForOtaUpdate();
      if (!check.isAvailable) return;

      const key = otaUpdateKeyFromManifest(check.manifest);
      pendingKey.current = key;
      setReleaseNotes(extractVerifiedReleaseNotes(check.manifest));

      if (wasOtaPromptDismissedThisSession(key)) return;

      const downloaded = await downloadOtaUpdate();
      if (!downloaded.ok && downloaded.reason !== "already_current") return;

      downloadedRef.current = true;
      presentWhenSafe();
    } catch {
      /* non-fatal — keep current bundle */
    } finally {
      inFlightRef.current = false;
    }
  }, [presentWhenSafe]);

  // Cold start + every foreground return
  useEffect(() => {
    void syncOnce();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void syncOnce();
    });
    return () => {
      sub.remove();
      clearWaiting();
    };
  }, [clearWaiting, syncOnce]);

  // Path became safe while an update is already downloaded
  useEffect(() => {
    if (downloadedRef.current && !applyingRef.current) {
      presentWhenSafe();
    }
  }, [pathname, busyTick, presentWhenSafe]);

  const onNotNow = useCallback(() => {
    if (applyingRef.current) return;
    dismissOtaPromptForSession(pendingKey.current);
    clearWaiting();
    setVisible(false);
    setPhase("ready");
    setErrorMessage(null);
  }, [clearWaiting]);

  const onUpdateNow = useCallback(() => {
    if (applyingRef.current) return;
    if (isUnsafe()) {
      setPhase("error");
      setVisible(true);
      setErrorMessage(
        t("ota_finishActionFirst") ||
          "Finish your current action first, then try Update now.",
      );
      return;
    }
    void applyNow();
  }, [applyNow, isUnsafe, t]);

  return (
    <>
      <OtaUpdateModal
        visible={visible}
        phase={phase}
        releaseNotes={releaseNotes}
        errorMessage={errorMessage}
        applying={applying}
        onUpdateNow={onUpdateNow}
        onNotNow={onNotNow}
        onDismissError={onNotNow}
      />
      <OtaSuccessToast
        visible={showSuccessToast}
        onHidden={() => setShowSuccessToast(false)}
      />
    </>
  );
}
