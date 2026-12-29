import { confirmAiSharing } from "@/lib/aiConsent";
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
import { captureAutoPartsPhoto, pickAutoPartsPhotos } from "@/lib/autopartsPhotoPicker";
import {
  smartScanBarcode,
  smartScanManual,
  smartScanPhotoUri,
  smartScanQr,
  type SmartScanMode,
  type SmartScanResult,
} from "@/lib/smartScanApi";
import { useScreenText } from "@/hooks/useScreenText";

const CODE_BARCODE_TYPES = [
  "qr",
  "ean13",
  "ean8",
  "upc_a",
  "upc_e",
  "code128",
  "code39",
] as const;

const MODES: Array<{ id: SmartScanMode; labelKey: string; fallback: string; icon: React.ComponentProps<typeof Feather>["name"] }> = [
  { id: "photo", labelKey: "autoparts_searchByPhoto", fallback: "Photo", icon: "camera" },
  { id: "code", labelKey: "autoparts_scanCode", fallback: "Scan Code", icon: "maximize" },
  { id: "manual", labelKey: "autoparts_lookup", fallback: "Manual", icon: "edit-3" },
];

function isQrScanType(type?: string | null): boolean {
  const t = String(type || "").toLowerCase();
  return t === "qr" || t.includes("qr");
}

async function lookupScannedCode(
  value: string,
  opts: { token?: string | null; preferQr?: boolean },
) {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Empty code");
  if (opts.preferQr) {
    try {
      return await smartScanQr(trimmed, { token: opts.token });
    } catch {
      return await smartScanBarcode(trimmed, { token: opts.token });
    }
  }
  try {
    const barcode = await smartScanBarcode(trimmed, { token: opts.token });
    if (barcode.matches?.length) return barcode;
    return await smartScanQr(trimmed, { token: opts.token });
  } catch {
    return await smartScanQr(trimmed, { token: opts.token });
  }
}

function isSafeInternalHref(href: string | null | undefined): href is string {
  if (!href) return false;
  if (/^https?:\/\//i.test(href) || href.startsWith("//")) return false;
  return href.startsWith("/autoparts/") || href.startsWith("/smart-scan");
}

export default function SmartScanScreen() {
  const tr = useScreenText();
  const insets = useSafeAreaInsets();
  const { t, lang } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string; module?: string }>();
  const initialMode = useMemo<SmartScanMode>(() => {
    const m = String(params.mode || "").toLowerCase();
    if (m === "photo" || m === "code" || m === "manual") return m;
    // Legacy deep links from older hubs / bookmarks
    if (m === "barcode" || m === "qr") return "code";
    return "photo";
  }, [params.mode]);
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<SmartScanMode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SmartScanResult | null>(null);
  const [manual, setManual] = useState({ q: "", barcode: "", oem: "" });
  const [code, setCode] = useState("");
  const [scannedOnce, setScannedOnce] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setScannedOnce(false);
    setResult(null);
    setError(null);
  }, [initialMode]);

  async function handleResult(scan: SmartScanResult) {
    // Never auto-open the first approximate match — show results for explicit user choice.
    setResult(scan);
  }

  async function pickAndUpload() {
    setError(null);
    let assets: ImagePicker.ImagePickerAsset[];
    try {
      assets = await pickAutoPartsPhotos(false);
    } catch (e: any) {
      setError(e?.message || tr("Photo selection failed"));
      return;
    }
    const picked = { canceled: assets.length === 0, assets };
    if (picked.canceled || !picked.assets?.[0]?.uri) return;
    if (!await confirmAiSharing(lang, "photo")) return;
    setResult(null);
    setBusy(true);
    try {
      const scan = await smartScanPhotoUri(picked.assets[0].uri, {
        aiConsent: "photo-v1",
        token,
        autoParts: params.module === "autoparts",
        mimeType: picked.assets[0].mimeType || "image/jpeg",
      });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || tr("Scan failed"));
    } finally {
      setBusy(false);
    }
  }

  async function captureAndUpload() {
    setError(null);
    let camAssets: ImagePicker.ImagePickerAsset[] = [];
    try {
      camAssets = await captureAutoPartsPhoto();
    } catch (e: any) {
      setError(e?.message === "CAMERA_PERMISSION_DENIED" ? tr("Camera permission denied.") : e?.message || tr("Camera failed"));
      return;
    }
    const cam = { canceled: camAssets.length === 0, assets: camAssets };
    if (cam.canceled || !cam.assets?.[0]?.uri) return;
    if (!await confirmAiSharing(lang, "photo")) return;
    setResult(null);
    setBusy(true);
    try {
      const scan = await smartScanPhotoUri(cam.assets[0].uri, {
        aiConsent: "photo-v1",
        token,
        autoParts: params.module === "autoparts",
        mimeType: cam.assets[0].mimeType || "image/jpeg",
      });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || tr("Scan failed"));
    } finally {
      setBusy(false);
    }
  }

  async function runCodeLookup() {
    if (!code.trim()) return;
    setResult(null);
    setBusy(true);
    setError(null);
    try {
      const scan = await lookupScannedCode(code, { token });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || tr("Lookup failed"));
    } finally {
      setBusy(false);
    }
  }

  async function runManual() {
    setResult(null);
    setBusy(true);
    setError(null);
    try {
      const scan = await smartScanManual(manual, { token });
      await handleResult(scan);
    } catch (e: any) {
      setError(e?.message || tr("Lookup failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} hitSlop={7} testID="auto-smart-scan-e80b98a1" onPress={() => router.back()} style={styles.backBtn}>
          <Feather name="arrow-left" size={18} color={T.white} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("autoparts_smartScan") || "Smart Scan"}</Text>
          <Text style={styles.sub}>{t("autoparts_smartScanSub") || "Photo · Scan Code · Manual"}</Text>
        </View>
      </View>

      <View style={styles.modes}>
        {MODES.map((m) => (
          <Pressable testID="auto-smart-scan-1052829f"
            key={m.id}
            onPress={() => { setMode(m.id); setScannedOnce(false); setResult(null); }}
            style={[styles.mode, mode === m.id && styles.modeActive]}
          >
            <Feather name={m.icon} size={14} color={mode === m.id ? T.white : T.green} />
            <Text style={[styles.modeText, mode === m.id && styles.modeTextActive]}>
              {t(m.labelKey) || m.fallback}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.body}>
        {(mode === "photo" || mode === "code") && (
          <View style={styles.cameraBox}>
            {!permission?.granted ? (
              <View style={styles.perm}>
                <Text style={styles.permText}>
                  {t("autoparts_cameraDenied") || "Camera permission required for live scan."}
                </Text>
                <Pressable testID="auto-smart-scan-b0152ee3" style={styles.btn} onPress={() => void requestPermission()}>
                  <Text style={styles.btnText}>{tr("Grant camera")}</Text>
                </Pressable>
              </View>
            ) : (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={
                  mode === "code"
                    ? { barcodeTypes: [...CODE_BARCODE_TYPES] }
                    : undefined
                }
                onBarcodeScanned={
                  mode === "code" && !scannedOnce && !busy
                    ? ({ data, type }) => {
                        setScannedOnce(true);
                        setCode(data);
                        void (async () => {
                          setResult(null);
                          setError(null);
                          setBusy(true);
                          try {
                            const scan = await lookupScannedCode(data, {
                              token,
                              preferQr: isQrScanType(type),
                            });
                            await handleResult(scan);
                          } catch (e: any) {
                            setError(e?.message || tr("Lookup failed"));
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
            <Pressable testID="auto-smart-scan-35be7af5" style={styles.btn} disabled={busy} onPress={() => void captureAndUpload()}>
              <Text style={styles.btnText}>{t("autoparts_capturePhoto") || "Capturer"}</Text>
            </Pressable>
            <Pressable testID="auto-smart-scan-0b197814" style={styles.btnSecondary} disabled={busy} onPress={() => void pickAndUpload()}>
              <Text style={styles.btnSecondaryText}>{t("autoparts_uploadPhoto") || "Importer"}</Text>
            </Pressable>
          </View>
        )}

        {mode === "code" && (
          <View style={styles.actions}>
            <Text style={styles.hint}>
              {t("autoparts_scanCodeHint") || "Point at a barcode or QR — detection is automatic."}
            </Text>
            {scannedOnce && !busy && (
              <Pressable style={styles.btnSecondary} onPress={() => {
                setScannedOnce(false);
                setCode("");
                setResult(null);
                setError(null);
              }}>
                <Text style={styles.btnSecondaryText}>{t("autoparts_scanAgain") || "Scan again"}</Text>
              </Pressable>
            )}
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={setCode}
              placeholder={t("autoparts_enterCode") || "Barcode or QR payload…"}
              placeholderTextColor={T.muted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable testID="auto-smart-scan-fc39fc20" style={styles.btn} disabled={busy} onPress={() => void runCodeLookup()}>
              <Text style={styles.btnText}>{t("autoparts_lookup") || "Lookup"}</Text>
            </Pressable>
            <Pressable testID="auto-smart-scan-497c1a6e" style={styles.btnSecondary} disabled={busy} onPress={() => void pickAndUpload()}>
              <Text style={styles.btnSecondaryText}>
                {t("autoparts_uploadPhoto") || "Photo → server decode"}
              </Text>
            </Pressable>
          </View>
        )}

        {mode === "manual" && (
          <View style={styles.actions}>
            <TextInput style={styles.input} value={manual.q} onChangeText={(v) => setManual((m) => ({ ...m, q: v }))} placeholder={tr("Search…")} placeholderTextColor={T.muted} />
            <TextInput style={styles.input} value={manual.barcode} onChangeText={(v) => setManual((m) => ({ ...m, barcode: v }))} placeholder={tr("Barcode")} placeholderTextColor={T.muted} />
            <TextInput style={styles.input} value={manual.oem} onChangeText={(v) => setManual((m) => ({ ...m, oem: v }))} placeholder="OEM" placeholderTextColor={T.muted} />
            <Pressable testID="auto-smart-scan-ad2015eb" style={styles.btn} disabled={busy} onPress={() => void runManual()}>
              <Text style={styles.btnText}>{t("autoparts_lookup") || "Rechercher"}</Text>
            </Pressable>
          </View>
        )}

        {busy && <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />}
        {error && <Text style={styles.err}>{error}</Text>}
        {result && result.matches.length === 0 && !busy && !error && (
          <Text style={styles.empty}>{t("autoparts_noScanMatchesBody") || "Aucun résultat."}</Text>
        )}
        {result && !busy && (result.matchType === "ai_unverified" || result.matchType === "fuzzy" || result.matchType === "external") && (
          <Text style={styles.empty}>
            {t("autoparts_scanVerifyFit") || "Possible match. Confirm the OEM number and vehicle fit before buying."}
            {result.confidence ? ` · ${result.confidence}` : ""}
          </Text>
        )}
        {result && result.matches.length > 0 && !busy && (
          <View style={{ marginTop: 12, gap: 8 }}>
            {result.matches.map((m, idx) => {
              const href =
                m.href
                || (m.listingId ? `/autoparts/product/${m.listingId}` : null)
                || (m.storeId ? `/autoparts/${m.storeId}` : null);
              const canOpen = href && isSafeInternalHref(href);
              return (
                <Pressable
                  key={`${m.title}-${idx}`}
                  style={styles.match}
                  disabled={!canOpen}
                  onPress={() => {
                    if (canOpen) router.push(href as any);
                  }}
                >
                  <Text style={styles.matchTitle}>{m.title}</Text>
                  {m.subtitle || m.oemNumber ? (
                    <Text style={styles.matchSub}>{m.subtitle || m.oemNumber}</Text>
                  ) : null}
                  {canOpen ? (
                    <Text style={styles.matchSub}>{tr("Tap to open")}</Text>
                  ) : null}
                </Pressable>
              );
            })}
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
  hint: { fontSize: 12, color: T.muted, lineHeight: 16, fontWeight: "500" },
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
