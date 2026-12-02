import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { autopartsTheme as T } from "@/lib/autopartsTheme";
import { moduleLabel } from "@/lib/globalSearchApi";
import {
  nativeRouteForSmartScanMatch,
  smartScanBarcode,
  smartScanManual,
  smartScanPhotoUri,
  smartScanQr,
  type SmartScanMode,
  type SmartScanResult,
} from "@/lib/smartScanApi";

export default function SmartScanScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { token } = useAuth();
  const { country } = useMarketplace();
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<SmartScanMode>("photo");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SmartScanResult | null>(null);
  const [manual, setManual] = useState({ q: "", barcode: "", oem: "" });
  const [code, setCode] = useState("");
  const [editableKeywords, setEditableKeywords] = useState("");
  const [scannedOnce, setScannedOnce] = useState(false);
  const inFlight = useRef(false);

  const modes = useMemo(
    () => [
      { id: "photo" as const, label: t("smartScan_modePhoto") || "Photo", icon: "camera" as const },
      { id: "barcode" as const, label: t("smartScan_modeBarcode") || "Barcode", icon: "maximize" as const },
      { id: "qr" as const, label: t("smartScan_modeQr") || "QR", icon: "grid" as const },
      { id: "manual" as const, label: t("smartScan_modeManual") || "Manual", icon: "edit-3" as const },
    ],
    [t],
  );

  async function handleResult(scan: SmartScanResult) {
    // Never auto-open the first approximate match — show all eligible results.
    setResult(scan);
    if (scan.editableKeywords) setEditableKeywords(scan.editableKeywords);
  }

  async function runGuarded<T>(fn: () => Promise<T>): Promise<T | null> {
    if (inFlight.current) return null;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e: any) {
      if (e?.code === "COUNTRY_REQUIRED") {
        setError(e?.message || t("smartScan_countryRequired") || "Select a marketplace country before scanning.");
      } else {
        setError(e?.message || t("smartScan_failed") || "Scan failed");
      }
      return null;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function pickAndUpload() {
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets?.[0]?.uri) return;
    const scan = await runGuarded(() =>
      smartScanPhotoUri(picked.assets[0].uri, {
        token,
        mimeType: picked.assets[0].mimeType || "image/jpeg",
      }),
    );
    if (scan) await handleResult(scan);
  }

  async function captureAndUpload() {
    const cam = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (cam.canceled || !cam.assets?.[0]?.uri) return;
    const scan = await runGuarded(() =>
      smartScanPhotoUri(cam.assets[0].uri, {
        token,
        mimeType: cam.assets[0].mimeType || "image/jpeg",
      }),
    );
    if (scan) await handleResult(scan);
  }

  async function runCodeLookup() {
    if (!code.trim()) return;
    const scan = await runGuarded(() =>
      mode === "qr"
        ? smartScanQr(code.trim(), { token })
        : smartScanBarcode(code.trim(), { token }),
    );
    if (scan) await handleResult(scan);
  }

  async function runManual() {
    const scan = await runGuarded(() =>
      smartScanManual(
        editableKeywords.trim()
          ? { q: editableKeywords.trim(), oem: manual.oem, barcode: manual.barcode }
          : manual,
        { token },
      ),
    );
    if (scan) await handleResult(scan);
  }

  function openMatch(href: string | null | undefined) {
    if (!href) return;
    router.push(href as any);
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button">
          <Feather name="arrow-left" size={18} color={T.white} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("autoparts_smartScan") || "Smart Scan"}</Text>
          <Text style={styles.sub}>
            {t("smartScan_subtitle") || "Photo · Barcode · QR · Manual — all Flexa modules"}
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={styles.location}>
          {t("smartScan_location") || "Location"}: {country || (t("smartScan_selectCountry") || "Select country")}
        </Text>

        <View style={styles.modes}>
          {modes.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => {
                setMode(m.id);
                setScannedOnce(false);
                setResult(null);
                setError(null);
              }}
              style={[styles.mode, mode === m.id && styles.modeActive]}
            >
              <Feather name={m.icon} size={14} color={mode === m.id ? T.white : T.green} />
              <Text style={[styles.modeText, mode === m.id && styles.modeTextActive]}>{m.label}</Text>
            </Pressable>
          ))}
        </View>

        {(mode === "photo" || mode === "barcode" || mode === "qr") && (
          <View style={styles.cameraBox}>
            {!permission?.granted ? (
              <View style={styles.perm}>
                <Text style={styles.permText}>
                  {t("autoparts_cameraDenied") || "Camera permission required for live scan."}
                </Text>
                <Pressable style={styles.btn} onPress={() => void requestPermission()}>
                  <Text style={styles.btnText}>{t("smartScan_grantCamera") || "Grant camera"}</Text>
                </Pressable>
              </View>
            ) : (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={
                  mode === "barcode" || mode === "qr"
                    ? {
                        barcodeTypes:
                          mode === "qr"
                            ? ["qr"]
                            : ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39"],
                      }
                    : undefined
                }
                onBarcodeScanned={
                  (mode === "barcode" || mode === "qr") && !scannedOnce && !busy
                    ? ({ data }) => {
                        setScannedOnce(true);
                        setCode(data);
                        void (async () => {
                          const scan = await runGuarded(() =>
                            mode === "qr"
                              ? smartScanQr(data, { token })
                              : smartScanBarcode(data, { token }),
                          );
                          if (scan) await handleResult(scan);
                          else setScannedOnce(false);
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
              <Text style={styles.btnText}>{t("autoparts_capturePhoto") || "Capture"}</Text>
            </Pressable>
            <Pressable style={styles.btnSecondary} disabled={busy} onPress={() => void pickAndUpload()}>
              <Text style={styles.btnSecondaryText}>{t("autoparts_uploadPhoto") || "Photo library"}</Text>
            </Pressable>
          </View>
        )}

        {(mode === "barcode" || mode === "qr") && (
          <View style={styles.actions}>
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={setCode}
              placeholder={
                mode === "qr"
                  ? t("smartScan_qrPlaceholder") || "QR payload…"
                  : t("smartScan_barcodePlaceholder") || "Barcode…"
              }
              placeholderTextColor={T.muted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable style={styles.btn} disabled={busy} onPress={() => void runCodeLookup()}>
              <Text style={styles.btnText}>{t("autoparts_lookup") || "Look up"}</Text>
            </Pressable>
            {scannedOnce ? (
              <Pressable style={styles.btnSecondary} disabled={busy} onPress={() => setScannedOnce(false)}>
                <Text style={styles.btnSecondaryText}>{t("smartScan_scanAgain") || "Scan again"}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {mode === "manual" && (
          <View style={styles.actions}>
            <TextInput
              style={styles.input}
              value={manual.q}
              onChangeText={(v) => setManual((m) => ({ ...m, q: v }))}
              placeholder={t("smartScan_searchPlaceholder") || "Search…"}
              placeholderTextColor={T.muted}
            />
            <TextInput
              style={styles.input}
              value={manual.barcode}
              onChangeText={(v) => setManual((m) => ({ ...m, barcode: v }))}
              placeholder={t("smartScan_barcodePlaceholder") || "Barcode"}
              placeholderTextColor={T.muted}
            />
            <TextInput
              style={styles.input}
              value={manual.oem}
              onChangeText={(v) => setManual((m) => ({ ...m, oem: v }))}
              placeholder={t("smartScan_oemPlaceholder") || "OEM / model"}
              placeholderTextColor={T.muted}
            />
            <Pressable style={styles.btn} disabled={busy} onPress={() => void runManual()}>
              <Text style={styles.btnText}>{t("autoparts_lookup") || "Look up"}</Text>
            </Pressable>
          </View>
        )}

        {result?.editableKeywords ? (
          <View style={styles.actions}>
            <Text style={styles.editLabel}>{t("smartScan_editKeywords") || "Edit detected search terms"}</Text>
            <TextInput
              style={styles.input}
              value={editableKeywords}
              onChangeText={setEditableKeywords}
              placeholderTextColor={T.muted}
            />
            <Pressable
              style={styles.btnSecondary}
              disabled={busy || !editableKeywords.trim()}
              onPress={() => void runManual()}
            >
              <Text style={styles.btnSecondaryText}>{t("smartScan_searchEdited") || "Search with edited terms"}</Text>
            </Pressable>
          </View>
        ) : null}

        {busy && <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />}
        {error && <Text style={styles.err}>{error}</Text>}
        {result && result.matches.length === 0 && !busy && (
          <Text style={styles.empty}>
            {t("autoparts_noScanMatchesBody") || "No matching products. Try another mode or edit keywords."}
          </Text>
        )}
        {result && result.matches.length > 0 && (
          <View style={{ marginTop: 12, gap: 8 }}>
            <Text style={styles.resultsHeader}>
              {t("smartScan_results") || "Results"} · {result.matches.length}
            </Text>
            {result.matches.map((m, idx) => {
              const href = nativeRouteForSmartScanMatch(m) || m.href;
              return (
                <Pressable
                  key={`${m.module}-${m.id}-${idx}`}
                  style={styles.match}
                  onPress={() => openMatch(href)}
                  disabled={!href}
                >
                  {m.imageUrl ? (
                    <Image source={{ uri: m.imageUrl }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                      <Feather name="package" size={16} color={T.muted} />
                    </View>
                  )}
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.matchTitle} numberOfLines={2}>{m.title}</Text>
                    <Text style={styles.matchSub} numberOfLines={1}>
                      {m.module ? moduleLabel(m.module as any) : m.subtitle || ""}
                      {m.price != null ? ` · ${m.currency || "USD"} ${Number(m.price).toFixed(2)}` : ""}
                      {m.verified ? ` · ${t("smartScan_verified") || "Verified"}` : ""}
                    </Text>
                  </View>
                  {href ? <Feather name="chevron-right" size={18} color={T.muted} /> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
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
  title: { color: T.white, fontSize: 17, fontWeight: "800" },
  sub: { color: "rgba(255,255,255,0.75)", fontSize: 11, marginTop: 2 },
  body: { padding: 14, gap: 12 },
  location: { fontSize: 12, fontWeight: "700", color: T.muted },
  modes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  mode: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: T.green,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: T.white,
  },
  modeActive: { backgroundColor: T.green },
  modeText: { fontSize: 12, fontWeight: "700", color: T.green },
  modeTextActive: { color: T.white },
  cameraBox: {
    height: 220,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#0F172A",
  },
  perm: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, gap: 10 },
  permText: { color: T.white, textAlign: "center", fontSize: 13 },
  actions: { gap: 8 },
  input: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(15,92,58,0.2)",
    backgroundColor: T.white,
    paddingHorizontal: 12,
    color: T.ink,
  },
  btn: {
    height: 44,
    borderRadius: 12,
    backgroundColor: T.green,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 14 },
  btnSecondary: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.green,
    backgroundColor: T.white,
    alignItems: "center",
    justifyContent: "center",
  },
  btnSecondaryText: { color: T.green, fontWeight: "800", fontSize: 14 },
  err: { color: "#B91C1C", fontSize: 13, marginTop: 8 },
  empty: { color: T.muted, textAlign: "center", marginTop: 16, fontSize: 13 },
  resultsHeader: { fontSize: 12, fontWeight: "800", color: T.muted, textTransform: "uppercase" },
  match: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(15,92,58,0.12)",
  },
  thumb: { width: 48, height: 48, borderRadius: 10, backgroundColor: "#F1F5F9" },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  matchTitle: { fontSize: 14, fontWeight: "700", color: T.ink },
  matchSub: { fontSize: 12, color: T.muted, marginTop: 2 },
  editLabel: { fontSize: 12, fontWeight: "700", color: T.ink },
});
