/**
 * Boots EAS Update sync once per cold start on native release builds.
 * Premium modal (not system Alert). Defers during unsafe activities.
 * Never prompts in Expo Go / web. Does not publish production OTAs.
 */
import { usePathname } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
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
  const ran = useRef(false);
  const applyingRef = useRef(false);
  const pendingManifest = useRef<unknown>(null);
  const pendingKey = useRef<string>("pending");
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

  const presentWhenSafe = useCallback(() => {
    if (wasOtaPromptDismissedThisSession(pendingKey.current)) return;
    if (visible || applyingRef.current) return;

    const tryShow = () => {
      if (wasOtaPromptDismissedThisSession(pendingKey.current)) return;
      if (isUnsafe()) return false;
      if (AppState.currentState !== "active") return false;
      setPhase("ready");
      setErrorMessage(null);
      setVisible(true);
      return true;
    };

    if (tryShow()) return;

    const unsubBusy = subscribeOtaBusy(() => {
      if (tryShow()) {
        unsubBusy();
        appSub?.remove();
      }
    });
    const appSub = AppState.addEventListener("change", (state) => {
      if (state === "active" && tryShow()) {
        unsubBusy();
        appSub.remove();
      }
    });
  }, [isUnsafe, visible]);

  useEffect(() => {
    if (ran.current) return;
    if (Platform.OS === "web") return;
    ran.current = true;

    const diag = getOtaDiagnostics();
    if (__DEV__ || !diag.isEnabled) return;

    let cancelled = false;

    const run = async () => {
      try {
        const check = await checkForOtaUpdate();
        if (cancelled || !check.isAvailable) return;

        const key = otaUpdateKeyFromManifest(check.manifest);
        pendingKey.current = key;
        pendingManifest.current = check.manifest;
        setReleaseNotes(extractVerifiedReleaseNotes(check.manifest));

        if (wasOtaPromptDismissedThisSession(key)) return;

        const downloaded = await downloadOtaUpdate();
        if (cancelled || !downloaded.ok) return;

        presentWhenSafe();
      } catch {
        /* non-fatal — keep embedded bundle */
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [presentWhenSafe]);

  const onNotNow = useCallback(() => {
    if (applyingRef.current) return;
    dismissOtaPromptForSession(pendingKey.current);
    setVisible(false);
    setPhase("ready");
    setErrorMessage(null);
  }, []);

  const onUpdateNow = useCallback(() => {
    if (applyingRef.current) return;
    if (isUnsafe()) {
      setPhase("error");
      setErrorMessage(
        t("ota_finishActionFirst") ||
          "Finish your current action first, then try Update now.",
      );
      return;
    }

    applyingRef.current = true;
    setApplying(true);
    setPhase("preparing");
    setErrorMessage(null);

    void (async () => {
      try {
        // Re-verify download before reload (handles interrupted network).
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
        // Auth token / cart / drafts live in AsyncStorage — survive reloadAsync.
        await reloadToApplyOta();
      } catch (e) {
        applyingRef.current = false;
        setApplying(false);
        setPhase("error");
        setErrorMessage(e instanceof Error ? e.message : "update_failed");
      }
    })();
  }, [isUnsafe, t]);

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
