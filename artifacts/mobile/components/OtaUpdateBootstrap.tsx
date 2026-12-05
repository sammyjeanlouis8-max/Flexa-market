/**
 * Boots EAS Update sync once per cold start on native release builds.
 * Never prompts in Expo Go / web. Applies downloaded updates on next idle reload opt-in.
 */
import React, { useEffect, useRef } from "react";
import { Alert, AppState, Platform } from "react-native";
import { checkForOtaUpdate, downloadOtaUpdate, getOtaDiagnostics, reloadToApplyOta } from "@/lib/otaUpdates";

export function OtaUpdateBootstrap() {
  const ran = useRef(false);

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
        const downloaded = await downloadOtaUpdate();
        if (cancelled || !downloaded.ok) return;

        // Defer reload until app is active so we do not interrupt background audio mid-flight.
        const ask = () => {
          Alert.alert(
            "Update ready",
            "A Flexa Market update was downloaded. Restart now to apply it?",
            [
              { text: "Later", style: "cancel" },
              {
                text: "Restart",
                onPress: () => {
                  void reloadToApplyOta();
                },
              },
            ],
          );
        };

        if (AppState.currentState === "active") ask();
        else {
          const sub = AppState.addEventListener("change", (state) => {
            if (state === "active") {
              sub.remove();
              ask();
            }
          });
        }
      } catch {
        /* non-fatal — keep embedded bundle */
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
