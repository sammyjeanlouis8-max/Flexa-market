import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import {
  smartScanBarcode,
  smartScanManual,
  smartScanPhotoUri,
  smartScanQr,
  type SmartScanMode,
  type SmartScanResult,
} from "@/lib/smartScanApi";

const VALID_MODES: SmartScanMode[] = ["photo", "barcode", "qr", "manual"];

function isSafeInternalHref(href: string | null | undefined): boolean {
  if (!href) return false;
  return href.startsWith("/autoparts/") || href.startsWith("/smart-scan");
}

function isUnsafeExternalUrl(value: string): boolean {
  return /^(https?:|javascript:|data:|file:)/i.test(value.trim());
}

export default function SmartScanScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const initialMode = VALID_MODES.includes(params.mode as SmartScanMode)
    ? (params.mode as SmartScanMode)
    : "photo";
  const [mode, setMode] = useState<SmartScanMode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SmartScanResult | null>(null);
  const [manual, setManual] = useState({ q: "", barcode: "", oem: "" });
  const [code, setCode] = useState("");
  const [scannedOnce, setScannedOnce] = useState(false);

  const modes = useMemo(
    () =>
      [
        { id: "photo" as const, label: t("autoparts_scanPhoto") || "Photo", icon: "camera" as const },
        { id: "barcode" as const, label: t("autoparts_scanBarcode") || "Barcode", icon: "maximize" as const },
        { id: "qr" as const, label: t("autoparts_scanQr") || "QR", icon: "grid" as const },
        { id: "manual" as const, label: t("autoparts_scanManual") || "Manual", icon: "edit-3" as const },
      ],
    [t],
  );

  useEffect(() => {
    if (VALID_MODES.includes(params.mode as SmartScanMode)) {
      setMode(params.mode as SmartScanMode);
      setScannedOnce(false);
      setResult(null);
      setError(null);
    }
  }, [params.mode]);

  async function handleResult(scan: SmartScanResult) {
    setResult(scan);
    const first = scan.matches[0];
    if (first?.listingId) {
      router.push(`/autoparts/product/${first.listingId}` as any);
      return;
    }
    if (first?.storeId) {
      router.push(`/autoparts/${first.storeId}` as any);
      return;
    }
    if (first?.href && isSafeInternalHref(first.href)) {
      router.push(first.href as any);
      return;
    }
    if (scan.decodedValue && isUnsafeExternalUrl(scan.decodedValue)) {
      setError(
        t("autoparts_qrUnsafe") ||
          "QR payload looks like an external URL and was not opened. Enter a catalog code manually.",
      );
    }
  }

  async function pickAndUpload() {
    setError(null);
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets?.[0]?.uri) return;
    setBusy(true);
    try {
      const scan = await smartScanPhotoUri(picked.assets[0].uri, {
        token,
        mimeType: picked.assets[0].mimeType || "image/jpeg",
      });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || "Scan failed");
    } finally {
      setBusy(false);
    }
  }

  async function captureAndUpload() {
    setError(null);
    const cam = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (cam.canceled || !cam.assets?.[0]?.uri) return;
    setBusy(true);
    try {
      const scan = await smartScanPhotoUri(cam.assets[0].uri, {
        token,
        mimeType: cam.assets[0].mimeType || "image/jpeg",
      });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || "Scan failed");
    } finally {
      setBusy(false);
    }
  }

  async function runCodeLookup() {
    if (!code.trim()) return;
    if (mode === "qr" && isUnsafeExternalUrl(code)) {
      setError(
        t("autoparts_qrUnsafe") ||
          "QR payload looks like an external URL and was not opened. Enter a catalog code manually.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const scan = mode === "qr"
        ? await smartScanQr(code.trim(), { token })
        : await smartScanBarcode(code.trim(), { token });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || "Lookup failed");
    } finally {
      setBusy(false);
    }
  }

  async function runManual() {
    setBusy(true);
    setError(null);
    try {
      const scan = await smartScanManual(manual, { token });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || "Lookup failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={18} color={T.white} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("autoparts_smartScan") || "Smart Scan"}</Text>
          <Text style={styles.sub}>{t("autoparts_smartScanSub") || "Photo · Barcode · QR · Manuel"}</Text>
        </View>
      </View>

      <View style={styles.modes}>
        {modes.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => { setMode(m.id); setScannedOnce(false); setResult(null); setError(null); }}
            style={[styles.mode, mode === m.id && styles.modeActive]}
            testID={`smart-scan-mode-${m.id}`}
          >
            <Feather name={m.icon} size={14} color={mode === m.id ? T.white : T.green} />
            <Text style={[styles.modeText, mode === m.id && styles.modeTextActive]}>{m.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.body}>
        {(mode === "photo" || mode === "barcode" || mode === "qr") && (
          <View style={styles.cameraBox}>
            {!permission?.granted ? (
              <View style={styles.perm}>
                <Text style={styles.permText}>
                  {t("autoparts_cameraDenied") || "Camera permission required for live scan."}
                </Text>
                <Pressable style={styles.btn} onPress={() => void requestPermission()}>
                  <Text style={styles.btnText}>Grant camera</Text>
                </Pressable>
              </View>
            ) : (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={
                  mode === "barcode" || mode === "qr"
                    ? { barcodeTypes: mode === "qr" ? ["qr"] : ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39"] }
                    : undefined
                }
                onBarcodeScanned={
                  (mode === "barcode" || mode === "qr") && !scannedOnce && !busy
                    ? ({ data }) => {
                        setScannedOnce(true);
                        setCode(data);
                        if (mode === "qr" && isUnsafeExternalUrl(data)) {
                          setError(
                            t("autoparts_qrUnsafe") ||
                              "QR payload looks like an external URL and was not opened. Enter a catalog code manually.",
                          );
                          return;
                        }
                        void (async () => {
                          setBusy(true);
                          try {
                            const scan = mode === "qr"
                              ? await smartScanQr(data, { token })
                              : await smartScanBarcode(data, { token });
                            await handleResult(scan);
                          } catch (e: any) {
                            setError(e?.message || "Lookup failed");
                            setScannedOnce(false);
                          } finally {
                            setBusy(false);
                          }
                        })();
                      }
                    : undefined
                }
              />
            )}
          </View>
        )}

        {mode === "photo" && (
          <View style={styles.actions}>
            <Pressable style={styles.btn} disabled={busy} onPress={() => void captureAndUpload()}>
              <Text style={styles.btnText}>{t("autoparts_capturePhoto") || "Capturer"}</Text>
            </Pressable>
            <Pressable style={styles.btnSecondary} disabled={busy} onPress={() => void pickAndUpload()}>
              <Text style={styles.btnSecondaryText}>{t("autoparts_uploadPhoto") || "Importer"}</Text>
            </Pressable>
          </View>
        )}

        {(mode === "barcode" || mode === "qr") && (
          <View style={styles.actions}>
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={setCode}
              placeholder={mode === "qr" ? "QR payload…" : "Barcode…"}
              placeholderTextColor={T.muted}
            />
            <Pressable style={styles.btn} disabled={busy} onPress={() => void runCodeLookup()}>
              <Text style={styles.btnText}>{t("autoparts_lookup") || "Rechercher"}</Text>
            </Pressable>
            <Pressable style={styles.btnSecondary} disabled={busy} onPress={() => void pickAndUpload()}>
              <Text style={styles.btnSecondaryText}>
                {t("autoparts_uploadPhoto") || "Photo → server decode"}
              </Text>
            </Pressable>
          </View>
        )}

        {mode === "manual" && (
          <View style={styles.actions}>
            <TextInput style={styles.input} value={manual.q} onChangeText={(v) => setManual((m) => ({ ...m, q: v }))} placeholder="Search…" placeholderTextColor={T.muted} />
            <TextInput style={styles.input} value={manual.barcode} onChangeText={(v) => setManual((m) => ({ ...m, barcode: v }))} placeholder="Barcode" placeholderTextColor={T.muted} />
            <TextInput style={styles.input} value={manual.oem} onChangeText={(v) => setManual((m) => ({ ...m, oem: v }))} placeholder="OEM" placeholderTextColor={T.muted} />
            <Pressable style={styles.btn} disabled={busy} onPress={() => void runManual()}>
              <Text style={styles.btnText}>{t("autoparts_lookup") || "Rechercher"}</Text>
            </Pressable>
          </View>
        )}

        {busy && <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />}
        {error && <Text style={styles.err}>{error}</Text>}
        {result && result.matches.length === 0 && !busy && (
          <Text style={styles.empty}>{t("autoparts_noScanMatchesBody") || "Aucun résultat."}</Text>
        )}
        {result && result.matches.length > 0 && (
          <View style={{ marginTop: 12, gap: 8 }}>
            {result.matches.map((m, idx) => (
              <View key={`${m.title}-${idx}`} style={styles.match}>
                <Text style={styles.matchTitle}>{m.title}</Text>
                {m.subtitle || m.oemNumber ? (
                  <Text style={styles.matchSub}>{m.subtitle || m.oemNumber}</Text>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.blush },
  header: {
    backgroundColor: T.green,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: T.white, fontSize: 18, fontWeight: "800" },
  sub: { color: "rgba(255,255,255,0.75)", fontSize: 11, marginTop: 2 },
  modes: { flexDirection: "row", gap: 6, padding: 12 },
  mode: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.white,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  modeActive: { backgroundColor: T.greenSoft, borderColor: T.greenSoft },
  modeText: { fontSize: 12, fontWeight: "700", color: T.green },
  modeTextActive: { color: T.white },
  body: { flex: 1, paddingHorizontal: 14 },
  cameraBox: {
    height: 260,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#111",
  },
  perm: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  permText: { color: T.white, textAlign: "center", marginBottom: 12 },
  actions: { marginTop: 12, gap: 8 },
  input: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: T.ink,
  },
  btn: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "800" },
  btnSecondary: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnSecondaryText: { color: T.green, fontWeight: "800" },
  err: { color: "#B91C1C", marginTop: 12 },
  empty: { color: T.muted, marginTop: 12, textAlign: "center" },
  match: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
  },
  matchTitle: { fontWeight: "800", color: T.ink },
  matchSub: { marginTop: 4, color: T.muted, fontSize: 12 },
});
