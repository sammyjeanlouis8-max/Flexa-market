import { confirmAiSharing } from "@/lib/aiConsent";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Camera,
  ImagePlus,
  Keyboard,
  RefreshCw,
  Scan,
  ScanBarcode,
  Upload,
} from "lucide-react";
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
import { prefersDesktopFilePicker } from "@/lib/desktopMedia";
import { openDesktopFilePicker } from "@/lib/desktopFilePicker";
import "@/components/autoparts/autoparts-desktop.css";

const MODES: Array<{ id: SmartScanMode; labelKey: string; fallback: string; icon: typeof Camera }> = [
  { id: "photo", labelKey: "autoparts.scanPhoto", fallback: "Photo", icon: Camera },
  { id: "code", labelKey: "autoparts.scanCode", fallback: "Barcode / QR", icon: Scan },
  { id: "manual", labelKey: "autoparts.scanManual", fallback: "OEM / Manual", icon: Keyboard },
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

/** Extract AI identification fields from server Gemini payload — never invent fitment. */
function readIdentification(raw: unknown): {
  partName?: string;
  manufacturer?: string;
  oemRefs: string[];
  vehicleHints: string[];
  note?: string;
} {
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const id =
    data.identification
    || data.ai
    || data.gemini
    || data.analysis
    || data.catalogProduct
    || {};
  const partName =
    id.partName || id.name || id.title || data.keywords || data.query || undefined;
  const manufacturer = id.manufacturer || id.brand || data.brand || undefined;
  const oemRaw = id.oemNumbers || id.oemRefs || id.oem || data.oemNumber || [];
  const oemRefs = Array.isArray(oemRaw)
    ? oemRaw.map(String).filter(Boolean)
    : oemRaw
      ? [String(oemRaw)]
      : [];
  const veh =
    id.possibleVehicles
    || id.vehicleHints
    || id.compatibilityHints
    || data.compatibleVehicles
    || [];
  const vehicleHints = Array.isArray(veh)
    ? veh.map((v) => (typeof v === "string" ? v : [v?.year, v?.make, v?.model].filter(Boolean).join(" "))).filter(Boolean)
    : [];
  return {
    partName: partName ? String(partName) : undefined,
    manufacturer: manufacturer ? String(manufacturer) : undefined,
    oemRefs,
    vehicleHints,
    note: data.message || data.note || id.note || undefined,
  };
}

export default function SmartScanPage() {
  const { t, i18n } = useTranslation();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const initialMode = useMemo(
    () => parseScanMode(new URLSearchParams(search).get("mode")),
    [search],
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dropRef = useRef<HTMLDivElement | null>(null);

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
  const [dragOver, setDragOver] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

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

  // Desktop Web: never auto-start webcam — prefer OS file picker / drag-drop.
  // Mobile web may still auto-open the camera for Smart Scan convenience.
  useEffect(() => {
    if (prefersDesktopFilePicker()) {
      stopCamera();
      return () => stopCamera();
    }
    if (mode === "photo" || mode === "code") {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [mode, startCamera, stopCamera]);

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
            applyResult(scan);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Lookup failed");
            cancelled = false;
          } finally {
            setBusy(false);
          }
          return;
        }
      } catch {
        /* keep polling */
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

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function applyResult(scan: SmartScanResult) {
    setResult(scan);
  }

  function openFullResults(scan: SmartScanResult) {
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
    if (!confirmAiSharing(i18n.language, "photo")) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(blob));
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const scan = await smartScanPhoto(blob, "photo-v1", filename, new URLSearchParams(search).get("module") === "autoparts");
      applyResult(scan);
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
    setResult(null);
    try {
      const scan = await lookupScannedCode(value);
      applyResult(scan);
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
    setResult(null);
    try {
      const scan = await smartScanManual(manual);
      applyResult(scan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setBusy(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError(t("autoparts.invalidImageType", { defaultValue: "Please choose an image file." }));
      return;
    }
    void runPhoto(file, file.name);
  }

  const identification = result ? readIdentification(result.raw) : null;

  return (
    <AutopartsPageGate>
      <AutopartsShell
        title={t("autoparts.smartScan", { defaultValue: "Smart Scan" })}
        subtitle={t("autoparts.smartScanSubDesktop", {
          defaultValue: prefersDesktopFilePicker()
            ? "Upload a photo, barcode/QR image, or enter an OEM number — results on the right."
            : "Upload, webcam, barcode, or OEM — AI results on the right.",
        })}
      >
        <div className="ap-scan-modes" role="tablist" aria-label="Smart Scan modes">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMode(m.id);
                  setError(null);
                }}
                className={`ap-scan-mode ${active ? "active" : ""}`}
                data-testid={`smart-scan-mode-${m.id}`}
              >
                <Icon size={14} />
                {t(m.labelKey, { defaultValue: m.fallback })}
              </button>
            );
          })}
        </div>

        <div className="ap-scan-layout" data-testid="smart-scan-desktop">
          {/* LEFT — capture tools */}
          <section className="ap-scan-panel ap-scan-capture">
            <h3>
              {t("autoparts.scanCaptureTitle", {
                defaultValue: prefersDesktopFilePicker() ? "Upload & identify" : "Capture & identify",
              })}
            </h3>

            {(mode === "photo" || mode === "code") && (
              <>
                <div
                  ref={dropRef}
                  className={`ap-scan-drop ${dragOver ? "drag-over" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  data-testid="smart-scan-dropzone"
                >
                  <Upload size={22} />
                  <p>
                    {t("autoparts.scanDropHint", {
                      defaultValue: "Drag & drop a part photo here, or upload below.",
                    })}
                  </p>
                  <button
                    type="button"
                    className="ap-btn ap-outline"
                    data-testid="smart-scan-upload"
                    onClick={() => {
                      if (prefersDesktopFilePicker()) {
                        void openDesktopFilePicker({ multiple: false, maxFiles: 1 })
                          .then((files) => {
                            const file = files[0];
                            if (file) void runPhoto(file, file.name);
                          })
                          .catch(() => {
                            setError(
                              t("upload.filePickerFailed", {
                                defaultValue: "Could not open file picker.",
                              }),
                            );
                          });
                        return;
                      }
                      fileRef.current?.click();
                    }}
                  >
                    <ImagePlus size={14} />
                    {t("upload.chooseFiles", { defaultValue: "Choose files" })}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void runPhoto(file, file.name);
                      e.target.value = "";
                    }}
                  />
                </div>

                {!prefersDesktopFilePicker() ? (
                <div className="ap-scan-webcam">
                  <div className="ap-scan-video-wrap">
                    <video ref={videoRef} playsInline muted />
                    {!cameraReady && (
                      <div className="ap-scan-video-overlay">
                        {cameraError
                          || t("autoparts.startingCamera", { defaultValue: "Starting camera…" })}
                      </div>
                    )}
                    {previewUrl && mode === "photo" && (
                      <img src={previewUrl} alt="" className="ap-scan-preview" />
                    )}
                  </div>
                  <div className="ap-scan-webcam-actions">
                    <button
                      type="button"
                      className="ap-btn ap-outline"
                      onClick={() => void startCamera()}
                    >
                      <Camera size={14} />
                      {t("autoparts.openWebcam", { defaultValue: "Open webcam" })}
                    </button>
                    {mode === "photo" && (
                      <button
                        type="button"
                        className="ap-btn ap-primary"
                        disabled={busy || !cameraReady}
                        onClick={() => void captureFrame()}
                        data-testid="smart-scan-capture"
                      >
                        {t("autoparts.capturePhoto", { defaultValue: "Capture photo" })}
                      </button>
                    )}
                  </div>
                </div>
                ) : (
                  previewUrl && mode === "photo" ? (
                    <div className="ap-scan-webcam">
                      <div className="ap-scan-video-wrap">
                        <img src={previewUrl} alt="" className="ap-scan-preview" />
                      </div>
                    </div>
                  ) : null
                )}

                {mode === "code" && (
                  <form
                    className="ap-scan-code-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fd = new FormData(e.currentTarget);
                      void runBarcodeOrQr(String(fd.get("code") || ""));
                    }}
                  >
                    <label>
                      <ScanBarcode size={14} />
                      {t("autoparts.enterCode", { defaultValue: "Barcode or QR payload…" })}
                    </label>
                    <div className="ap-scan-code-row">
                      <input
                        name="code"
                        placeholder={t("autoparts.enterCode", {
                          defaultValue: "Barcode or QR payload…",
                        })}
                        autoCapitalize="off"
                        autoCorrect="off"
                        data-testid="smart-scan-code-input"
                      />
                      <button type="submit" className="ap-btn ap-primary" disabled={busy}>
                        {t("autoparts.lookup", { defaultValue: "Lookup" })}
                      </button>
                    </div>
                    <p className="ap-scan-hint">
                      {t("autoparts.scanCodeHint", {
                        defaultValue: "Point at a barcode or QR — detection is automatic when supported.",
                      })}
                    </p>
                  </form>
                )}
              </>
            )}

            {mode === "manual" && (
              <form onSubmit={runManual} className="ap-scan-manual" data-testid="smart-scan-manual">
                <label>{t("autoparts.oemSearch", { defaultValue: "OEM Search" })}</label>
                <input
                  value={manual.oem}
                  onChange={(e) => setManual((m) => ({ ...m, oem: e.target.value }))}
                  placeholder={t("autoparts.oem", { defaultValue: "OEM number" })}
                  data-testid="smart-scan-oem"
                />
                <input
                  value={manual.barcode}
                  onChange={(e) => setManual((m) => ({ ...m, barcode: e.target.value }))}
                  placeholder={t("autoparts.barcode", { defaultValue: "Barcode" })}
                />
                <input
                  value={manual.q}
                  onChange={(e) => setManual((m) => ({ ...m, q: e.target.value }))}
                  placeholder={t("autoparts.searchPlaceholder", {
                    defaultValue: "Search parts, OEM number, brand…",
                  })}
                />
                <button type="submit" className="ap-btn ap-primary" disabled={busy}>
                  {busy
                    ? t("common.loading", { defaultValue: "Loading…" })
                    : t("autoparts.lookup", { defaultValue: "Lookup" })}
                </button>
              </form>
            )}

            {error && (
              <div className="ap-scan-error" role="alert">
                <p>{error}</p>
                <button
                  type="button"
                  className="ap-btn ap-outline"
                  onClick={() => setError(null)}
                >
                  <RefreshCw size={14} />
                  {t("autoparts.retry", { defaultValue: "Dismiss & retry" })}
                </button>
              </div>
            )}
          </section>

          {/* RIGHT — AI / marketplace results */}
          <section className="ap-scan-panel ap-scan-results" data-testid="smart-scan-results">
            <h3>
              {t("autoparts.scanResultsTitle", { defaultValue: "AI identification & matches" })}
            </h3>

            {!busy && result && ["ai_unverified", "fuzzy", "external"].includes(result.matchType || "") && (
              <p role="note">{t("autoparts.scanVerifyFit", { defaultValue: "Possible match. Confirm the OEM number and vehicle fit before buying." })}</p>
            )}
            {busy && (
              <div className="ap-scan-loading">
                {t("autoparts.scanning", { defaultValue: "Identifying part…" })}
              </div>
            )}

            {!busy && !result && (
              <AutopartsEmpty
                title={t("autoparts.scanResultsEmptyTitle", {
                  defaultValue: "Results appear here",
                })}
                body={t("autoparts.scanResultsEmptyBody", {
                  defaultValue:
                    prefersDesktopFilePicker()
                      ? "Upload a part photo or barcode/QR image, or enter an OEM number. Matching marketplace products will show on the right."
                      : "Upload or capture a part photo, scan a barcode, or enter an OEM number. Matching marketplace products will show on the right.",
                })}
              />
            )}

            {!busy && result && (
              <>
                <div className="ap-scan-id-card">
                  <dl>
                    <div>
                      <dt>{t("autoparts.possiblePartName", { defaultValue: "Possible part name" })}</dt>
                      <dd>{identification?.partName || result.query || result.decodedValue || "—"}</dd>
                    </div>
                    <div>
                      <dt>{t("autoparts.manufacturer", { defaultValue: "Manufacturer" })}</dt>
                      <dd>
                        {identification?.manufacturer
                          || result.matches.find((m) => m.brand)?.brand
                          || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("autoparts.oemReferences", { defaultValue: "OEM references" })}</dt>
                      <dd>
                        {identification?.oemRefs.length
                          ? identification.oemRefs.join(", ")
                          : result.matches.find((m) => m.oemNumber)?.oemNumber
                            || result.decodedValue
                            || "—"}
                      </dd>
                    </div>
                    <div>
                      <dt>
                        {t("autoparts.vehicleCompatibilityHints", {
                          defaultValue: "Vehicle compatibility",
                        })}
                      </dt>
                      <dd>
                        {identification?.vehicleHints.length ? (
                          <ul className="ap-scan-hints-list">
                            {identification.vehicleHints.map((h) => (
                              <li key={h}>
                                {h}
                                <span className="ap-scan-unconfirmed">
                                  {" "}
                                  ({t("autoparts.unconfirmedFitment", {
                                    defaultValue: "unconfirmed hint",
                                  })})
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="ap-scan-muted">
                            {t("autoparts.noConfirmedFitment", {
                              defaultValue:
                                "No confirmed vehicle compatibility from this scan. Verify with My Garage or the seller.",
                            })}
                          </span>
                        )}
                      </dd>
                    </div>
                  </dl>
                  {identification?.note && (
                    <p className="ap-scan-note">{identification.note}</p>
                  )}
                </div>

                <h4 className="ap-scan-matches-heading">
                  {t("autoparts.matchingProducts", {
                    defaultValue: "Matching marketplace products",
                  })}
                </h4>

                {result.matches.length === 0 ? (
                  <AutopartsEmpty
                    title={t("autoparts.noScanMatches", { defaultValue: "No matches" })}
                    body={t("autoparts.noScanMatchesBody", {
                      defaultValue: "No marketplace products found for this scan.",
                    })}
                    action={
                      <Link href="/autoparts/categories" className="ap-btn ap-outline">
                        {t("autoparts.tabProducts", { defaultValue: "Shop Parts" })}
                      </Link>
                    }
                  />
                ) : (
                  <ul className="ap-scan-match-list">
                    {result.matches.map((m, idx) => {
                      const href =
                        m.href
                        || (m.listingId ? `/autoparts/product/${m.listingId}` : undefined)
                        || (m.storeId ? `/autoparts/store/${m.storeId}` : undefined);
                      return (
                        <li key={`${m.id ?? idx}-${m.title}`}>
                          {href ? (
                            <Link href={href} className="ap-scan-match">
                              {m.imageUrl ? (
                                <img src={m.imageUrl} alt="" loading="lazy" />
                              ) : (
                                <span className="ap-scan-match-ph" />
                              )}
                              <div>
                                <strong>{m.title}</strong>
                                <small>
                                  {[m.brand, m.oemNumber, m.subtitle].filter(Boolean).join(" · ") || "—"}
                                </small>
                                {m.price != null && (
                                  <em>
                                    {m.currency || "USD"} {Number(m.price).toFixed(2)}
                                  </em>
                                )}
                              </div>
                            </Link>
                          ) : (
                            <div className="ap-scan-match">
                              <span className="ap-scan-match-ph" />
                              <div>
                                <strong>{m.title}</strong>
                                <small>{m.subtitle || "—"}</small>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

                <button
                  type="button"
                  className="ap-btn ap-outline ap-scan-full-results"
                  onClick={() => openFullResults(result)}
                >
                  {t("autoparts.viewFullScanResults", { defaultValue: "Open full results page" })}
                </button>
              </>
            )}

            {history.length > 0 && (
              <section className="ap-scan-history">
                <h4>{t("autoparts.scanHistory", { defaultValue: "History" })}</h4>
                {history.slice(0, 6).map((h) => (
                  <div key={h.id} className="ap-scan-history-row">
                    <span className="mode">{h.mode}</span>
                    <span className="val">{h.decodedValue || h.query || "—"}</span>
                    {h.matchCount != null ? <span className="count">{h.matchCount}</span> : null}
                  </div>
                ))}
              </section>
            )}
          </section>
        </div>
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
