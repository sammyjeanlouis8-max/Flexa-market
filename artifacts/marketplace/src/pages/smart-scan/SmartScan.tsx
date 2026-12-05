import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { Camera, ImagePlus, Keyboard, Scan } from "lucide-react";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchSmartScanHistory,
  smartScanBarcode,
  smartScanManual,
  smartScanPhoto,
  smartScanQr,
  type SmartScanHistoryItem,
  type SmartScanMode,
  type SmartScanResult,
} from "@/lib/smartScanApi";

const MODES: Array<{ id: SmartScanMode; labelKey: string; fallback: string; icon: typeof Camera }> = [
  { id: "photo", labelKey: "autoparts.scanPhoto", fallback: "Photo", icon: Camera },
  { id: "code", labelKey: "autoparts.scanCode", fallback: "Scan Code", icon: Scan },
  { id: "manual", labelKey: "autoparts.scanManual", fallback: "Manual", icon: Keyboard },
];

const LIVE_CODE_FORMATS = [
  "qr_code",
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
];

function parseScanMode(raw: string | null): SmartScanMode {
  if (raw === "photo" || raw === "code" || raw === "manual") return raw;
  if (raw === "barcode" || raw === "qr") return "code";
  return "photo";
}

function isQrFormat(format?: string | null): boolean {
  const f = String(format || "").toLowerCase();
  return f.includes("qr");
}

async function lookupScannedCode(value: string, preferQr?: boolean): Promise<SmartScanResult> {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("Empty code");
  if (preferQr) {
    try {
      return await smartScanQr(trimmed);
    } catch {
      return await smartScanBarcode(trimmed);
    }
  }
  try {
    const barcode = await smartScanBarcode(trimmed);
    if (barcode.matches?.length) return barcode;
    return await smartScanQr(trimmed);
  } catch {
    return await smartScanQr(trimmed);
  }
}

export default function SmartScanPage() {
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const initialMode = useMemo(
    () => parseScanMode(new URLSearchParams(search).get("mode")),
    [search],
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<SmartScanMode>(initialMode);
  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);
  const [manual, setManual] = useState({ q: "", barcode: "", oem: "" });
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SmartScanResult | null>(null);
  const [history, setHistory] = useState<SmartScanHistoryItem[]>([]);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!window.isSecureContext) {
      setCameraError(
        t("autoparts.cameraNeedsHttps", {
          defaultValue: "Camera requires HTTPS. Use file upload instead.",
        }),
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        t("autoparts.cameraUnavailable", {
          defaultValue: "Camera unavailable on this device. Use file upload.",
        }),
      );
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
    } catch {
      setCameraError(
        t("autoparts.cameraDenied", {
          defaultValue: "Camera permission denied. Use file upload instead.",
        }),
      );
    }
  }, [stopCamera, t]);

  useEffect(() => {
    if (mode === "photo" || mode === "code") {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [mode, startCamera, stopCamera]);

  // Live barcode + QR detection when the browser supports BarcodeDetector.
  useEffect(() => {
    if (mode !== "code" || !cameraReady || busy) return;
    const Detector = (window as any).BarcodeDetector;
    if (!Detector || !videoRef.current) return;

    let cancelled = false;
    let detector: { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string; format?: string }>> };
    try {
      detector = new Detector({ formats: LIVE_CODE_FORMATS });
    } catch {
      return;
    }

    const tick = async () => {
      if (cancelled || !videoRef.current) return;
      try {
        const codes = await detector.detect(videoRef.current);
        const hit = codes.find((c) => c.rawValue);
        if (hit?.rawValue) {
          cancelled = true;
          setBusy(true);
          setError(null);
          try {
            const scan = await lookupScannedCode(hit.rawValue, isQrFormat(hit.format));
            goToResults(scan);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Lookup failed");
            cancelled = false;
          } finally {
            setBusy(false);
          }
          return;
        }
      } catch {
        // keep polling
      }
      if (!cancelled) window.setTimeout(() => void tick(), 450);
    };

    const timer = window.setTimeout(() => void tick(), 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, cameraReady, busy]);

  useEffect(() => {
    fetchSmartScanHistory()
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  function goToResults(scan: SmartScanResult) {
    setResult(scan);
    const matches = scan.matches.map((m) => ({
      title: m.title,
      subtitle: m.subtitle || m.oemNumber || m.barcode || undefined,
      href:
        m.href
        || (m.listingId ? `/autoparts/product/${m.listingId}` : undefined)
        || (m.storeId ? `/autoparts/store/${m.storeId}` : undefined)
        || "/autoparts/categories",
    }));
    const qs = new URLSearchParams({
      mode: scan.mode,
      q: scan.decodedValue || scan.query || "",
      matches: JSON.stringify(matches),
    });
    setLocation(`/autoparts/scan-results?${qs.toString()}`);
  }

  async function captureFrame() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return;
    await runPhoto(blob);
  }

  async function runPhoto(blob: Blob, filename = "scan.jpg") {
    setBusy(true);
    setError(null);
    try {
      const scan = await smartScanPhoto(blob, filename);
      goToResults(scan);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Scan failed");
    } finally {
      setBusy(false);
    }
  }

  async function runBarcodeOrQr(value: string) {
    if (!value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const scan = await lookupScannedCode(value);
      goToResults(scan);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lookup failed");
    } finally {
      setBusy(false);
    }
  }

  async function runManual(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const scan = await smartScanManual(manual);
      goToResults(scan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AutopartsPageGate>
      <AutopartsShell
        title={t("autoparts.smartScan", { defaultValue: "Smart Scan" })}
        subtitle={t("autoparts.smartScanSub", {
          defaultValue: "Photo · Scan Code · Manual",
        })}
      >
        <div className="mb-4 flex gap-1 overflow-x-auto">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  active
                    ? "bg-[hsl(152,45%,32%)] text-white"
                    : "border border-[hsl(152,20%,88%)] bg-white text-foreground"
                }`}
                data-testid={`smart-scan-mode-${m.id}`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t(m.labelKey, { defaultValue: m.fallback })}
              </button>
            );
          })}
        </div>

        {(mode === "photo" || mode === "code") && (
          <div className="space-y-3">
            <div className="relative overflow-hidden rounded-2xl border border-[hsl(152,20%,88%)] bg-black aspect-[4/3]">
              <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
              {!cameraReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-[hsl(152,20%,12%)] px-4 text-center text-sm text-white/80">
                  {cameraError
                    || t("autoparts.startingCamera", { defaultValue: "Starting camera…" })}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {mode === "photo" && (
                <button
                  type="button"
                  disabled={busy || !cameraReady}
                  onClick={() => void captureFrame()}
                  className="rounded-xl bg-[hsl(152,45%,32%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {t("autoparts.capturePhoto", { defaultValue: "Capturer" })}
                </button>
              )}
              {mode === "code" && (
                <form
                  className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    void runBarcodeOrQr(String(fd.get("code") || ""));
                  }}
                >
                  <p className="w-full text-[11px] text-muted-foreground sm:hidden">
                    {t("autoparts.scanCodeHint", {
                      defaultValue: "Point at a barcode or QR — detection is automatic.",
                    })}
                  </p>
                  <input
                    name="code"
                    placeholder={t("autoparts.enterCode", {
                      defaultValue: "Barcode or QR payload…",
                    })}
                    className="min-w-0 flex-1 rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
                    autoCapitalize="off"
                    autoCorrect="off"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[hsl(152,45%,32%)] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {t("autoparts.lookup", { defaultValue: "Lookup" })}
                  </button>
                </form>
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm font-bold"
              >
                <ImagePlus className="h-4 w-4" />
                {t("autoparts.uploadPhoto", { defaultValue: "Importer une photo" })}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void runPhoto(file, file.name);
                }}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {mode === "code"
                ? t("autoparts.scanCodeHint", {
                    defaultValue: "Point at a barcode or QR — detection is automatic.",
                  })
                : t("autoparts.scanServerDecodeHint", {
                    defaultValue:
                      "Live decode uses the server when available. Photo upload always works as a fallback.",
                  })}
            </p>
          </div>
        )}

        {mode === "manual" && (
          <form onSubmit={runManual} className="space-y-3 rounded-2xl border border-[hsl(152,20%,88%)] bg-white p-4">
            <input
              value={manual.q}
              onChange={(e) => setManual((m) => ({ ...m, q: e.target.value }))}
              placeholder={t("autoparts.searchPlaceholder", { defaultValue: "Rechercher…" })}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            />
            <input
              value={manual.barcode}
              onChange={(e) => setManual((m) => ({ ...m, barcode: e.target.value }))}
              placeholder={t("autoparts.barcode", { defaultValue: "Code-barres" })}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            />
            <input
              value={manual.oem}
              onChange={(e) => setManual((m) => ({ ...m, oem: e.target.value }))}
              placeholder={t("autoparts.oem", { defaultValue: "N° OEM" })}
              className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[hsl(152,45%,32%)] py-3 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy
                ? t("common.loading", { defaultValue: "Loading…" })
                : t("autoparts.lookup", { defaultValue: "Rechercher" })}
            </button>
          </form>
        )}

        {error && <p className="mt-3 text-sm font-semibold text-red-600">{error}</p>}
        {busy && (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("autoparts.scanning", { defaultValue: "Scan en cours…" })}
          </p>
        )}

        {result && result.matches.length === 0 && !busy && (
          <div className="mt-4">
            <AutopartsEmpty
              title={t("autoparts.noScanMatches", { defaultValue: "Aucun résultat" })}
              body={t("autoparts.noScanMatchesBody", {
                defaultValue: "Aucun produit trouvé pour ce scan.",
              })}
            />
          </div>
        )}

        {history.length > 0 && (
          <section className="mt-6 space-y-2">
            <h3 className="text-sm font-extrabold">
              {t("autoparts.scanHistory", { defaultValue: "Historique" })}
            </h3>
            {history.slice(0, 8).map((h) => (
              <div key={h.id} className="rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2 text-xs">
                <span className="font-bold uppercase">{h.mode}</span>
                {" · "}
                {h.decodedValue || h.query || "—"}
                {h.matchCount != null ? ` · ${h.matchCount}` : ""}
              </div>
            ))}
          </section>
        )}

        <Link href="/autoparts" className="mt-6 inline-flex text-xs font-bold text-[hsl(152,45%,35%)]">
          ← {t("autoparts.backHome", { defaultValue: "Back to Autoparts" })}
        </Link>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
