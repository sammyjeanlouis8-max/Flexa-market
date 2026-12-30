import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  endServicesLiveLocation,
  recoverServicesBookingPin,
  upsertServicesLiveLocation,
  verifyServicesEndPin,
  verifyServicesStartPin,
} from "@/lib/servicesSafetyApi";
import { servicesTheme as T } from "@/lib/servicesTheme";
import { useScreenText } from "@/hooks/useScreenText";

type Mode = "start" | "end";

export default function ServicesPinsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ bookingId?: string; id?: string }>();
  const bookingId = Number(params.bookingId || params.id);
  const valid = useMemo(() => Number.isFinite(bookingId) && bookingId > 0, [bookingId]);

  const [mode, setMode] = useState<Mode>("start");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [liveSharing, setLiveSharing] = useState(false);
  const watchRef = useRef<Location.LocationSubscription | null>(null);

  useEffect(() => {
    return () => {
      watchRef.current?.remove();
      watchRef.current = null;
    };
  }, []);

  async function startLiveShare() {
    if (!valid || !token) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setErr(t("services_liveGpsDenied") || "Location permission denied");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await upsertServicesLiveLocation(
        bookingId,
        { lat: pos.coords.latitude, lng: pos.coords.longitude },
        { token },
      );
      watchRef.current?.remove();
      watchRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 15000,
          distanceInterval: 25,
        },
        (next) => {
          void upsertServicesLiveLocation(
            bookingId,
            { lat: next.coords.latitude, lng: next.coords.longitude },
            { token },
          ).catch(() => undefined);
        },
      );
      setLiveSharing(true);
      setMsg(t("services_liveGpsOn") || "Live location sharing is on.");
    } catch (e: any) {
      setErr(e?.message || t("services_loadError"));
    } finally {
      setBusy(false);
    }
  }

  async function stopLiveShare() {
    if (!valid || !token) return;
    setBusy(true);
    setErr(null);
    try {
      watchRef.current?.remove();
      watchRef.current = null;
      await endServicesLiveLocation(bookingId, { token });
      setLiveSharing(false);
      setMsg(t("services_liveGpsOff") || "Live location sharing stopped.");
    } catch (e: any) {
      setErr(e?.message || t("services_loadError"));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!valid || !token || pin.trim().length < 4) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      if (mode === "start") {
        await verifyServicesStartPin(bookingId, pin.trim(), { token });
        setMsg(t("services_safetyStartPinOk") || "Start PIN verified.");
      } else {
        await verifyServicesEndPin(bookingId, pin.trim(), { token });
        setMsg(t("services_safetyEndPinOk") || "End PIN verified.");
      }
      setPin("");
    } catch (e: any) {
      setErr(e?.message || t("services_loadError"));
    } finally {
      setBusy(false);
    }
  }

  async function recover() {
    if (!valid || !token) return;
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await recoverServicesBookingPin(bookingId, { reason: "user_request" }, { token });
      setMsg(res.message || t("services_safetyPinRecoveryOk") || "PIN recovery requested.");
    } catch (e: any) {
      setErr(e?.message || t("services_loadError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ServicesShell
      title={t("services_safetyPinsTitle") || "Start / End PIN"}
      subtitle={valid ? tr("Booking #{0}", bookingId) : undefined}
    >
      {!valid ? (
        <Text style={styles.err}>{t("services_loadError") || "Invalid booking"}</Text>
      ) : (
        <View style={styles.stack}>
          <Text style={styles.body}>
            {t("services_safetyPinsBody")
              || "Share the PIN only with the other party for this booking."}
          </Text>

          <View style={styles.tabs}>
            {(["start", "end"] as const).map((m) => (
              <Pressable testID="auto-pins-8aa791db"
                key={m}
                style={[styles.tab, mode === m && styles.tabActive]}
                onPress={() => setMode(m)}
              >
                <Text style={[styles.tabText, mode === m && styles.tabTextActive]}>
                  {m === "start"
                    ? t("services_safetyStartPin") || "Start PIN"
                    : t("services_safetyEndPin") || "End PIN"}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            style={styles.pin}
            value={pin}
            onChangeText={(v) => setPin(v.replace(/\D/g, "").slice(0, 8))}
            keyboardType="number-pad"
            placeholder="••••"
            placeholderTextColor={T.muted}
            maxLength={8}
            secureTextEntry
          />

          <Pressable testID="auto-pins-91e075a0"
            style={[styles.btnOrange, (busy || pin.length < 4) && styles.disabled]}
            disabled={busy || pin.length < 4}
            onPress={() => void submit()}
          >
            <Text style={styles.btnText}>
              {busy ? t("loading") || "…" : t("services_safetyVerifyPin") || "Verify PIN"}
            </Text>
          </Pressable>

          <Pressable
            testID="auto-pins-live-gps"
            style={[styles.btnGreen, busy && styles.disabled]}
            disabled={busy}
            onPress={() => void (liveSharing ? stopLiveShare() : startLiveShare())}
          >
            <Text style={styles.btnText}>
              {liveSharing
                ? t("services_liveGpsStop") || "Stop sharing GPS"
                : t("services_liveGpsStart") || "Share live GPS"}
            </Text>
          </Pressable>

          <Pressable testID="auto-pins-11f28b2c" style={styles.btnOutline} disabled={busy} onPress={() => void recover()}>
            <Text style={styles.btnOutlineText}>
              {t("services_safetyPinRecovery") || "Forgot PIN — request recovery"}
            </Text>
          </Pressable>

          {msg ? <Text style={styles.ok}>{msg}</Text> : null}
          {err ? <Text style={styles.err}>{err}</Text> : null}

          <Pressable testID="auto-pins-8bc2b574" onPress={() => router.push("/services/safety" as any)}>
            <Text style={styles.link}>{t("services_safetyCenter") || "Safety Center"}</Text>
          </Pressable>
        </View>
      )}
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12, paddingBottom: 24 },
  body: { fontSize: 13, color: T.muted, lineHeight: 18 },
  tabs: {
    flexDirection: "row",
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.line,
    padding: 4,
    gap: 4,
  },
  tab: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  tabActive: { backgroundColor: T.green },
  tabText: { fontSize: 13, fontWeight: "700", color: T.muted },
  tabTextActive: { color: T.white },
  pin: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 12,
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 10,
    textAlign: "center",
    color: T.ink,
  },
  btnOrange: {
    backgroundColor: T.orange,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnGreen: {
    backgroundColor: T.green,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnOutline: {
    borderWidth: 1,
    borderColor: T.line,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: T.white,
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 14 },
  btnOutlineText: { color: T.green, fontWeight: "700", fontSize: 13 },
  disabled: { opacity: 0.5 },
  ok: {
    backgroundColor: "#ECFDF5",
    color: "#065F46",
    borderRadius: 12,
    overflow: "hidden",
    padding: 10,
    fontSize: 12,
    fontWeight: "600",
  },
  err: { color: "#B91C1C", fontSize: 13, fontWeight: "600" },
  link: { color: T.green, fontWeight: "800", fontSize: 13, marginTop: 4 },
});
