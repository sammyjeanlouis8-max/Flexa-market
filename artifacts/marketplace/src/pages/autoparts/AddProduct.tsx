import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import {
  Camera,
  ImagePlus,
  ScanBarcode,
  QrCode,
  Sparkles,
  Trash2,
  Eye,
  Upload,
} from "lucide-react";
import { useUpload } from "@workspace/object-storage-web";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  allowedAutopartsCurrencies,
  createAutopartsListing,
  currencyForAutopartsCountry,
  fetchAutopartsCategories,
  fetchMyAutopartsStores,
  publishAutopartsListing,
  createAutopartsListingFitment,
  scanAutopartsProductImage,
  updateAutopartsListing,
  type AutopartsCategory,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import { smartScanBarcode, smartScanQr } from "@/lib/smartScanApi";
import { prefersDesktopFilePicker } from "@/lib/desktopMedia";
import { openDesktopFilePicker } from "@/lib/desktopFilePicker";
import { MarketplaceDynamicForm } from "@/components/marketplace/MarketplaceDynamicForm";

const DRAFT_KEY = "flexa_autoparts_add_product_draft_v1";
const MAX_PHOTOS = 8;

type DraftForm = {
  title: string;
  description: string;
  price: string;
  currency: string;
  condition: string;
  barcode: string;
  qrCode: string;
  oemNumber: string;
  brand: string;
  stockQuantity: string;
  categoryId: string;
  compatibilityNotes: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYearFrom: string;
  vehicleYearTo: string;
  photos: string[];
  catalogProductId: number | null;
  storeId: number | null;
  categoryAttributes: Record<string, unknown>;
};

const emptyForm = (): DraftForm => ({
  title: "",
  description: "",
  price: "",
  currency: "USD",
  condition: "new",
  barcode: "",
  qrCode: "",
  oemNumber: "",
  brand: "",
  stockQuantity: "",
  categoryId: "",
  compatibilityNotes: "",
  vehicleMake: "",
  vehicleModel: "",
  vehicleYearFrom: "",
  vehicleYearTo: "",
  photos: [],
  catalogProductId: null,
  storeId: null,
  categoryAttributes: {},
});

function localizedCategoryName(cat: AutopartsCategory, lang: string): string {
  const l = (lang || "en").slice(0, 2).toLowerCase();
  if (l === "fr" && cat.nameFr) return cat.nameFr;
  if (l === "ht" && cat.nameHt) return cat.nameHt;
  if (l === "es" && cat.nameEs) return cat.nameEs;
  return cat.nameEn || cat.slug;
}

export default function AutopartsAddProductPage() {
  const { t, i18n } = useTranslation();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const queryStoreId = useMemo(() => {
    const id = new URLSearchParams(search).get("storeId");
    return id ? Number(id) : null;
  }, [search]);

  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [stores, setStores] = useState<AutopartsStore[]>([]);
  const [categories, setCategories] = useState<AutopartsCategory[]>([]);
  const [form, setForm] = useState<DraftForm>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [liveScan, setLiveScan] = useState<"barcode" | "qr" | null>(null);
  const [liveScanHint, setLiveScanHint] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const scanVideoRef = useRef<HTMLVideoElement | null>(null);
  const scanStreamRef = useRef<MediaStream | null>(null);
  const scanLoopRef = useRef<number | null>(null);

  const { uploadFile } = useUpload({
    basePath: "/api/storage",
    throwOnError: true,
  });

  const selectedCategorySlug = useMemo(() => {
    const cat = categories.find((c) => String(c.id) === String(form.categoryId));
    return cat?.slug ? String(cat.slug).toLowerCase() : "";
  }, [categories, form.categoryId]);

  useEffect(() => {
    let cancelled = false;
    setMetaLoading(true);
    setMetaError(null);
    setStores([]);
    Promise.all([fetchMyAutopartsStores(), fetchAutopartsCategories()]).then(([rows, cats]) => {
      if (cancelled) return;
      const storeRows = rows.filter((s) => s.status === "approved");
      setStores(storeRows);
      setCategories(cats);
      setForm((f) => {
        const next = { ...f };
        const selected =
          (queryStoreId && storeRows.find((s) => s.id === queryStoreId)) ||
          (storeRows.length === 1 ? storeRows[0] : null) ||
          (f.storeId ? storeRows.find((s) => s.id === f.storeId) : null);
        if (selected) {
          next.storeId = selected.id;
          if (!f.currency || f.currency === "USD") {
            next.currency = currencyForAutopartsCountry(selected.country);
          }
        }
        return next;
      });
    }).catch((e) => { if (!cancelled) setMetaError(e?.message || "Could not load stores"); })
      .finally(() => { if (!cancelled) setMetaLoading(false); });
    return () => {
      cancelled = true;
    };
  }, [queryStoreId]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as DraftForm;
      if (parsed && typeof parsed === "object") {
        setForm({ ...emptyForm(), ...parsed, photos: parsed.photos || [] });
        setDraftRestored(true);
        setNotice(
          t("autoparts.draftRestored", {
            defaultValue: "Unfinished draft restored. Review before publishing.",
          }),
        );
      }
    } catch {
      /* ignore */
    }
  }, [t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
      } catch {
        /* ignore quota */
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [form]);

  const selectedStore = stores.find((s) => s.id === form.storeId) || null;
  const currencies = allowedAutopartsCurrencies(selectedStore?.country);

  function clearDraft() {
    localStorage.removeItem(DRAFT_KEY);
  }

  function stopLiveScan() {
    if (scanLoopRef.current != null) {
      window.clearInterval(scanLoopRef.current);
      scanLoopRef.current = null;
    }
    const stream = scanStreamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      scanStreamRef.current = null;
    }
    if (scanVideoRef.current) scanVideoRef.current.srcObject = null;
    setLiveScan(null);
    setLiveScanHint(null);
  }

  useEffect(() => () => stopLiveScan(), []);

  async function compressImageFile(file: File, maxEdge = 1600, quality = 0.82): Promise<File> {
    if (!file.type.startsWith("image/")) return file;
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return file;
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (!blob) return file;
      return new File([blob], file.name.replace(/\.\w+$/, ".jpg") || "product.jpg", {
        type: "image/jpeg",
      });
    } catch {
      return file;
    }
  }

  async function uploadFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList).slice(0, MAX_PHOTOS - form.photos.length);
    if (!files.length) return;
    setError(null);
    for (let i = 0; i < files.length; i++) {
      const file = await compressImageFile(files[i]);
      setUploadProgress(
        t("autoparts.uploadingPhoto", {
          defaultValue: "Uploading photo {{current}}/{{total}}…",
          current: i + 1,
          total: files.length,
        }),
      );
      try {
        const result = (await uploadFile(file)) as {
          objectPath?: string;
          url?: string;
        } | null;
        const objectPath = result?.objectPath || "";
        const url = result?.url
          || (objectPath
            ? (objectPath.startsWith("/") ? objectPath : `/api/storage/objects/${objectPath}`)
            : "");
        if (!url) throw new Error("Upload returned no URL");
        setForm((f) => ({ ...f, photos: [...f.photos, url].slice(0, MAX_PHOTOS) }));
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : t("autoparts.uploadFailed", { defaultValue: "Photo upload failed. Retry." }),
        );
        break;
      }
    }
    setUploadProgress(null);
  }

  async function startLiveScan(kind: "barcode" | "qr") {
    setError(null);
    setLiveScanHint(null);
    stopLiveScan();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(
        t("autoparts.cameraUnavailable", {
          defaultValue: "Camera unavailable on this device. Enter the code manually.",
        }),
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      scanStreamRef.current = stream;
      setLiveScan(kind);
      // Attach after render
      window.setTimeout(async () => {
        const video = scanVideoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        const Detector = (window as any).BarcodeDetector as
          | (new (opts?: { formats?: string[] }) => {
              detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
            })
          | undefined;
        if (!Detector) {
          setLiveScanHint(
            t("autoparts.scanServerDecodeHint", {
              defaultValue: "Live decode unavailable in this browser. Capture a frame or type the code.",
            }),
          );
          return;
        }
        const formats =
          kind === "qr"
            ? ["qr_code"]
            : ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"];
        const detector = new Detector({ formats });
        let locked = false;
        scanLoopRef.current = window.setInterval(async () => {
          if (locked || !scanVideoRef.current) return;
          try {
            const codes = await detector.detect(scanVideoRef.current);
            const value = codes[0]?.rawValue?.trim();
            if (!value) return;
            locked = true;
            stopLiveScan();
            setForm((f) =>
              kind === "barcode" ? { ...f, barcode: value } : { ...f, qrCode: value },
            );
            await runBarcodeLookup(kind, value);
          } catch {
            /* keep scanning */
          }
        }, 450);
      }, 50);
    } catch {
      setError(
        t("autoparts.cameraDenied", {
          defaultValue: "Camera permission denied. Enter the code manually.",
        }),
      );
      stopLiveScan();
    }
  }

  async function retryLastUploadHint() {
    fileRef.current?.click();
  }

  async function runBarcodeLookup(kind: "barcode" | "qr", override?: string) {
    const code = (override || (kind === "barcode" ? form.barcode : form.qrCode)).trim();
    if (!code) {
      setError(
        kind === "barcode"
          ? t("autoparts.barcodeRequired", { defaultValue: "Enter a barcode to look up" })
          : t("autoparts.qrRequired", { defaultValue: "Enter a QR payload to look up" }),
      );
      return;
    }
    setLookupBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = kind === "barcode" ? await smartScanBarcode(code) : await smartScanQr(code);
      const match =
        result.matches.find((m) => (m as any).type === "catalog" || (m as any).type === "listing") ||
        result.matches[0];
      if (!match) {
        setNotice(
          t("autoparts.catalogNotFound", {
            defaultValue: "No catalog match. Fill product details manually — never invent missing fields.",
          }),
        );
        return;
      }
      setForm((f) => ({
        ...f,
        title: f.title || match.title || "",
        brand: f.brand || match.brand || "",
        oemNumber: f.oemNumber || match.oemNumber || "",
        barcode: f.barcode || match.barcode || (kind === "barcode" ? code : f.barcode),
        qrCode: kind === "qr" ? code : f.qrCode,
        description: f.description || match.subtitle || "",
      }));
      const rawId =
        (match as { catalogProductId?: number }).catalogProductId ??
        (typeof match.id === "number" ? match.id : null);
      if ((match as any).type === "catalog" && rawId != null) {
        setForm((f) => ({ ...f, catalogProductId: Number(rawId) }));
      }
      setNotice(
        t("autoparts.catalogImported", {
          defaultValue: "Catalog fields imported. Confirm details; set your own price, stock, and condition.",
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lookup failed");
    } finally {
      setLookupBusy(false);
    }
  }

  async function runAiIdentify(file?: File) {
    let blob: Blob | null = file || null;
    if (!blob && form.photos[0]) {
      try {
        const res = await fetch(form.photos[0]);
        blob = await res.blob();
      } catch {
        blob = null;
      }
    }
    if (!blob) {
      setError(
        t("autoparts.aiNeedsPhoto", {
          defaultValue: "Add a product photo first, then run AI identify.",
        }),
      );
      fileRef.current?.click();
      return;
    }
    setAiBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { suggestion, note } = await scanAutopartsProductImage(blob, {
        language: i18n.language,
        title: form.title,
        description: form.description,
      });
      setForm((f) => {
        const categoryGuess = suggestion.partCategory || suggestion.category || "";
        const matched = categories.find(
          (c) =>
            c.slug === categoryGuess ||
            c.nameEn?.toLowerCase() === categoryGuess.toLowerCase() ||
            c.nameFr?.toLowerCase() === categoryGuess.toLowerCase(),
        );
        return {
          ...f,
          title: f.title || suggestion.title || "",
          description: f.description || suggestion.description || "",
          brand: f.brand || suggestion.brand || suggestion.manufacturer || "",
          oemNumber: f.oemNumber || suggestion.oemNumber || "",
          barcode: f.barcode || suggestion.barcodeOrQr || f.barcode,
          categoryId: f.categoryId || (matched ? String(matched.id) : f.categoryId),
        };
      });
      setNotice(
        note ||
          t("autoparts.aiSuggestionsReady", {
            defaultValue: "AI suggestions filled empty fields only. Review and edit before publishing — never invent missing OEM/brand data.",
          }),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("autoparts.aiUnavailable", {
              defaultValue: "AI identification unavailable. Continue manually.",
            }),
      );
    } finally {
      setAiBusy(false);
    }
  }

  function validateForPublish(): string | null {
    if (!selectedStore || selectedStore.status !== "approved") return t("autoparts.missingStore", { defaultValue: "Store is required" });
    if (form.photos.length < 1) {
      return t("autoparts.photoRequired", {
        defaultValue: "At least one successfully uploaded product image is required.",
      });
    }
    if (!form.title.trim()) return t("autoparts.titleRequired", { defaultValue: "Title is required" });
    if (!form.categoryId) return t("autoparts.categoryRequired", { defaultValue: "Category is required" });
    const price = Number(form.price);
    if (!form.price || !Number.isFinite(price) || price <= 0 || price > Number.MAX_SAFE_INTEGER) {
      return t("autoparts.priceRequired", { defaultValue: "Valid price is required" });
    }
    if (!form.condition) return t("autoparts.conditionRequired", { defaultValue: "Condition is required" });
    const stock = Number(form.stockQuantity);
    if (form.stockQuantity === "" || !Number.isSafeInteger(stock) || stock < 0) {
      return t("autoparts.stockRequired", { defaultValue: "Stock quantity must be a whole number" });
    }
    if (form.photos.some((url) => /^(file|content|blob|data):/i.test(String(url)) || !/^https:\/\//i.test(String(url)))) {
      return t("autoparts.photoRequired", { defaultValue: "Product photos must finish uploading before publish." });
    }
    return null;
  }

  async function saveAndPublish(e?: FormEvent) {
    e?.preventDefault();
    const validation = validateForPublish();
    if (validation) {
      setError(validation);
      setPreview(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const compatibility = form.compatibilityNotes.trim();
      const description = [form.description.trim(), compatibility ? `Fitment: ${compatibility}` : ""]
        .filter(Boolean)
        .join("\n\n");
      const payload = {
        storeId: form.storeId,
        title: form.title.trim(),
        description,
        price: Number(form.price),
        currency: form.currency,
        condition: form.condition,
        barcode: form.barcode.trim() || undefined,
        oemNumber: form.oemNumber.trim() || undefined,
        brand: form.brand.trim() || undefined,
        stockQuantity: Number(form.stockQuantity) || 0,
        categoryId: Number(form.categoryId),
        categorySlug: selectedCategorySlug || undefined,
        categoryAttributes: form.categoryAttributes || {},
        requireCategoryForm: true,
        photos: form.photos,
        catalogProductId: form.catalogProductId ?? undefined,
      };
      let listing = await createAutopartsListing(payload);
      // Ensure photos/category persisted then publish
      listing = await updateAutopartsListing(listing.id, payload);
      listing = await publishAutopartsListing(listing.id);
      const make = form.vehicleMake.trim();
      const model = form.vehicleModel.trim();
      if (make && model) {
        await createAutopartsListingFitment(listing.id, {
          make,
          model,
          yearFrom: form.vehicleYearFrom ? Number(form.vehicleYearFrom) : null,
          yearTo: form.vehicleYearTo
            ? Number(form.vehicleYearTo)
            : form.vehicleYearFrom
              ? Number(form.vehicleYearFrom)
              : null,
          status: "verified",
        });
      }
      clearDraft();
      setLocation(`/autoparts/product/${listing.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function saveDraftOnly() {
    if (!selectedStore || selectedStore.status !== "approved" || !form.title.trim()) {
      setError(
        t("autoparts.draftNeedsTitleStore", {
          defaultValue: "Title and store are required to save a server draft.",
        }),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const listing = await createAutopartsListing({
        storeId: form.storeId,
        title: form.title.trim(),
        description: form.description.trim(),
        price: Number(form.price) || 0,
        currency: form.currency,
        condition: form.condition || "new",
        barcode: form.barcode.trim() || undefined,
        oemNumber: form.oemNumber.trim() || undefined,
        brand: form.brand.trim() || undefined,
        stockQuantity: Number(form.stockQuantity) || 0,
        categoryId: form.categoryId ? Number(form.categoryId) : undefined,
        categorySlug: selectedCategorySlug || undefined,
        categoryAttributes: form.categoryAttributes || {},
        photos: form.photos,
        catalogProductId: form.catalogProductId ?? undefined,
      });
      setNotice(
        t("autoparts.draftSavedServer", {
          defaultValue: "Draft saved. You can publish from inventory when ready.",
        }),
      );
      clearDraft();
      setLocation(`/autoparts/merchant?highlight=${listing.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  if (metaLoading || metaError || stores.length === 0) {
    return (
      <AutopartsPageGate requireAuth>
        <AutopartsShell title={t("autoparts.addProduct", { defaultValue: "Add Product" })}>
          {metaLoading ? <p role="status">{t("common.loading", { defaultValue: "Loading…" })}</p> : (
            <div role="status" className="rounded-xl border bg-white p-4">
              <p>{metaError || t("autoparts.approvedStoreRequired", { defaultValue: "An approved store is required to add products." })}</p>
              <Link href="/autoparts/merchant" className="mt-3 inline-block font-bold text-[#287A55]">
                {t("autoparts.merchantTitle", { defaultValue: "My Account" })}
              </Link>
            </div>
          )}
        </AutopartsShell>
      </AutopartsPageGate>
    );
  }

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.addProduct", { defaultValue: "Add Product" })}
        subtitle={t("autoparts.addProductSub", {
          defaultValue: "Photo, scan, or AI assist — then review and publish.",
        })}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPreview(true);
          }}
          className="mx-auto w-full max-w-[1100px] space-y-4"
          data-testid="autoparts-add-product-form"
        >
          {draftRestored && notice && (
            <p className="rounded-xl bg-[#E8F5EE] px-3 py-2 text-xs font-medium text-[#0B3929]">{notice}</p>
          )}

          {/* Store */}
          <section className="rounded-2xl border border-[rgba(11,57,41,0.12)] bg-white p-4 shadow-sm">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.yourStore", { defaultValue: "Store" })} *
              </span>
              <select
                value={form.storeId ?? ""}
                onChange={(e) => {
                  const id = Number(e.target.value) || null;
                  const store = stores.find((s) => s.id === id);
                  setForm((f) => ({
                    ...f,
                    storeId: id,
                    currency: store ? currencyForAutopartsCountry(store.country) : f.currency,
                  }));
                }}
                className="w-full rounded-xl border border-[rgba(11,57,41,0.14)] px-3 py-2.5 text-sm"
                required
              >
                <option value="">{t("autoparts.selectStore", { defaultValue: "Select store" })}</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </select>
            </label>
            {stores.length === 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                <Link href="/autoparts/register" className="font-bold text-[#287A55]">
                  {t("autoparts.register", { defaultValue: "Register Store" })}
                </Link>
              </p>
            )}
          </section>

          {/* Photos */}
          <section className="rounded-2xl border border-[rgba(11,57,41,0.12)] bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#0F172A]">
                {t("autoparts.productPhotos", { defaultValue: "Product photos" })} *
              </h3>
              <span className="text-[11px] text-muted-foreground">
                {form.photos.length}/{MAX_PHOTOS}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {form.photos.map((url) => (
                <div key={url} className="relative h-20 w-20 overflow-hidden rounded-xl border bg-[#E8F3EC]">
                  <img src={url} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                    onClick={() => setForm((f) => ({ ...f, photos: f.photos.filter((p) => p !== url) }))}
                    aria-label="Remove"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {!prefersDesktopFilePicker() && (
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#0B3929] px-3 text-xs font-bold text-white"
              >
                <Camera className="h-3.5 w-3.5" />
                {t("autoparts.capturePhoto", { defaultValue: "Capture" })}
              </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (prefersDesktopFilePicker()) {
                    void openDesktopFilePicker({
                      multiple: true,
                      maxFiles: Math.max(1, MAX_PHOTOS - form.photos.length),
                    })
                      .then((files) => {
                        if (files.length) void uploadFiles(files);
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
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[rgba(11,57,41,0.14)] bg-white px-3 text-xs font-bold text-[#0B3929]"
                data-testid="autoparts-choose-files"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {t("upload.chooseFiles", { defaultValue: "Choose files" })}
              </button>
              <button
                type="button"
                disabled={aiBusy || form.photos.length === 0}
                onClick={() => void runAiIdentify()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#287A55] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {aiBusy
                  ? t("common.loading", { defaultValue: "…" })
                  : t("autoparts.aiIdentify", { defaultValue: "AI Identify" })}
              </button>
              {error && uploadProgress === null && form.photos.length === 0 && (
                <button
                  type="button"
                  onClick={() => void retryLastUploadHint()}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {t("autoparts.retryUpload", { defaultValue: "Retry upload" })}
                </button>
              )}
            </div>
            {uploadProgress && <p className="text-xs font-medium text-[#287A55]">{uploadProgress}</p>}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void uploadFiles(e.target.files);
                e.target.value = "";
              }}
            />
            {!prefersDesktopFilePicker() && (
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void uploadFiles(e.target.files);
                e.target.value = "";
              }}
            />
            )}
          </section>

          {/* Scan */}
          <section className="rounded-2xl border border-[rgba(11,57,41,0.12)] bg-white p-4 shadow-sm space-y-3">
            <h3 className="text-sm font-extrabold text-[#0F172A]">
              {t("autoparts.scanLookup", { defaultValue: "Barcode / QR lookup" })}
            </h3>
            <div className="flex flex-wrap gap-2">
              {!prefersDesktopFilePicker() && (
              <>
              <button
                type="button"
                disabled={lookupBusy}
                onClick={() => void startLiveScan("barcode")}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#287A55] px-3 text-xs font-bold text-white disabled:opacity-60"
              >
                <ScanBarcode className="h-3.5 w-3.5" />
                {t("autoparts.scanBarcode", { defaultValue: "Scan barcode" })}
              </button>
              <button
                type="button"
                disabled={lookupBusy}
                onClick={() => void startLiveScan("qr")}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#0B3929] px-3 text-xs font-bold text-white disabled:opacity-60"
              >
                <QrCode className="h-3.5 w-3.5" />
                {t("autoparts.scanQr", { defaultValue: "Scan QR" })}
              </button>
              </>
              )}
              {prefersDesktopFilePicker() && (
                <p className="text-xs text-muted-foreground">
                  {t("upload.desktopScanHint", {
                    defaultValue: "On desktop, upload a barcode or QR image via Choose files, or enter the code manually below.",
                  })}
                </p>
              )}
            </div>
            {liveScan && (
              <div className="overflow-hidden rounded-xl border border-[rgba(11,57,41,0.14)] bg-black">
                <video ref={scanVideoRef} className="h-48 w-full object-cover" muted playsInline />
                <div className="flex items-center justify-between gap-2 bg-[#0B3929] px-3 py-2">
                  <p className="text-[11px] font-medium text-white/90">
                    {liveScanHint
                      || t("autoparts.scanning", { defaultValue: "Point camera at code…" })}
                  </p>
                  <button
                    type="button"
                    onClick={() => stopLiveScan()}
                    className="rounded-lg bg-white/15 px-2 py-1 text-[11px] font-bold text-white"
                  >
                    {t("common.cancel", { defaultValue: "Cancel" })}
                  </button>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <input
                value={form.barcode}
                onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
                className="min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-sm"
                placeholder={t("autoparts.enterBarcode", { defaultValue: "Enter barcode…" })}
              />
              <button
                type="button"
                disabled={lookupBusy}
                onClick={() => void runBarcodeLookup("barcode")}
                className="inline-flex items-center gap-1 rounded-xl bg-[#287A55] px-3 text-xs font-bold text-white disabled:opacity-60"
              >
                <ScanBarcode className="h-4 w-4" />
                {t("autoparts.lookup", { defaultValue: "Lookup" })}
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={form.qrCode}
                onChange={(e) => setForm((f) => ({ ...f, qrCode: e.target.value }))}
                className="min-w-0 flex-1 rounded-xl border px-3 py-2.5 text-sm"
                placeholder={t("autoparts.enterQr", { defaultValue: "Paste / enter QR…" })}
              />
              <button
                type="button"
                disabled={lookupBusy}
                onClick={() => void runBarcodeLookup("qr")}
                className="inline-flex items-center gap-1 rounded-xl bg-[#0B3929] px-3 text-xs font-bold text-white disabled:opacity-60"
              >
                <QrCode className="h-4 w-4" />
                QR
              </button>
            </div>
          </section>

          {/* Core fields */}
          <section className="grid gap-3 rounded-2xl border border-[rgba(11,57,41,0.12)] bg-white p-4 shadow-sm md:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.productTitle", { defaultValue: "Title" })} *
              </span>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.category", { defaultValue: "Category" })} *
              </span>
              <select
                required
                value={form.categoryId}
                onChange={(e) => {
                  const next = e.target.value;
                  if (
                    form.categoryId &&
                    next !== form.categoryId &&
                    Object.keys(form.categoryAttributes || {}).length > 0 &&
                    !window.confirm(
                      t("form.categoryChangeWarn", {
                        defaultValue:
                          "Changing category clears incompatible category fields. Continue?",
                      }),
                    )
                  ) {
                    return;
                  }
                  setForm((f) => ({ ...f, categoryId: next, categoryAttributes: {} }));
                }}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
                data-testid="autoparts-category"
              >
                <option value="">{t("autoparts.selectCategory", { defaultValue: "Select category" })}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {localizedCategoryName(c, i18n.language)}
                  </option>
                ))}
              </select>
            </label>
            {selectedCategorySlug ? (
              <MarketplaceDynamicForm
                module="autoparts"
                categorySlug={selectedCategorySlug}
                purpose="publish"
                values={form.categoryAttributes || {}}
                onChange={(categoryAttributes) => setForm((f) => ({ ...f, categoryAttributes }))}
                testId="autoparts-category-form"
              />
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#64748B]">
                  {t("autoparts.price", { defaultValue: "Price" })} *
                </span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#64748B]">
                  {t("autoparts.currency", { defaultValue: "Currency" })} *
                </span>
                <select
                  value={form.currency}
                  onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                >
                  {currencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#64748B]">
                  {t("autoparts.condition", { defaultValue: "Condition" })} *
                </span>
                <select
                  value={form.condition}
                  onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value }))}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                >
                  <option value="new">{t("autoparts.conditionNew", { defaultValue: "New" })}</option>
                  <option value="used">{t("autoparts.conditionUsed", { defaultValue: "Used" })}</option>
                  <option value="refurbished">
                    {t("autoparts.conditionRefurbished", { defaultValue: "Refurbished" })}
                  </option>
                  <option value="remanufactured">
                    {t("autoparts.conditionRemanufactured", { defaultValue: "Remanufactured" })}
                  </option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#64748B]">
                  {t("autoparts.stock", { defaultValue: "Stock" })} *
                </span>
                <input
                  required
                  type="number"
                  min="0"
                  value={form.stockQuantity}
                  onChange={(e) => setForm((f) => ({ ...f, stockQuantity: e.target.value }))}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.brand", { defaultValue: "Brand" })}
              </span>
              <input
                value={form.brand}
                onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value }))}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.oem", { defaultValue: "OEM number" })}
              </span>
              <input
                value={form.oemNumber}
                onChange={(e) => setForm((f) => ({ ...f, oemNumber: e.target.value }))}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block space-y-1 md:col-span-2">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.description", { defaultValue: "Description" })}
              </span>
              <textarea
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                rows={3}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block space-y-1 md:col-span-2">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.fitmentVehicle", { defaultValue: "Vehicle fitment (seller-confirmed)" })}
              </span>
              <input
                value={form.vehicleMake}
                onChange={(e) => setForm((f) => ({ ...f, vehicleMake: e.target.value }))}
                placeholder={t("autoparts.make", { defaultValue: "Make" })}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
              />
              <input
                value={form.vehicleModel}
                onChange={(e) => setForm((f) => ({ ...f, vehicleModel: e.target.value }))}
                placeholder={t("autoparts.model", { defaultValue: "Model" })}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={form.vehicleYearFrom}
                  onChange={(e) => setForm((f) => ({ ...f, vehicleYearFrom: e.target.value }))}
                  placeholder={t("autoparts.yearFrom", { defaultValue: "Year from" })}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                />
                <input
                  value={form.vehicleYearTo}
                  onChange={(e) => setForm((f) => ({ ...f, vehicleYearTo: e.target.value }))}
                  placeholder={t("autoparts.yearTo", { defaultValue: "Year to" })}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm"
                />
              </div>
            </label>
            <label className="block space-y-1 md:col-span-2">
              <span className="text-xs font-bold text-[#64748B]">
                {t("autoparts.compatibilityOptional", {
                  defaultValue: "Vehicle compatibility notes (optional — verified only)",
                })}
              </span>
              <textarea
                value={form.compatibilityNotes}
                onChange={(e) => setForm((f) => ({ ...f, compatibilityNotes: e.target.value }))}
                rows={2}
                placeholder={t("autoparts.compatibilityPlaceholder", {
                  defaultValue: "Only list fitment you can verify. Do not rely on AI guesses.",
                })}
                className="w-full rounded-xl border px-3 py-2.5 text-sm"
              />
            </label>
          </section>

          {notice && !draftRestored && (
            <p className="rounded-xl bg-[#E8F5EE] px-3 py-2 text-xs font-medium text-[#0B3929]">{notice}</p>
          )}
          {error && (
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={busy}
              onClick={() => void saveDraftOnly()}
              className="flex-1 rounded-xl border border-[rgba(11,57,41,0.2)] py-3 text-sm font-bold text-[#0B3929] disabled:opacity-60"
            >
              {t("autoparts.saveDraft", { defaultValue: "Save draft" })}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#FF7518] py-3 text-sm font-extrabold text-white disabled:opacity-60"
              data-testid="autoparts-preview-product"
            >
              <Eye className="h-4 w-4" />
              {t("autoparts.previewProduct", { defaultValue: "Preview" })}
            </button>
          </div>
        </form>

        {preview && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
              <h3 className="text-lg font-black text-[#0F172A]">
                {t("autoparts.previewTitle", { defaultValue: "Product preview" })}
              </h3>
              {form.photos[0] && (
                <img src={form.photos[0]} alt="" className="mt-3 h-44 w-full rounded-xl object-cover" />
              )}
              <p className="mt-3 text-base font-extrabold">{form.title}</p>
              <p className="text-sm font-bold text-[#287A55]">
                {form.price} {form.currency} · {form.condition} · {t("autoparts.stock", { defaultValue: "Stock" })}{" "}
                {form.stockQuantity}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {categories.find((c) => String(c.id) === form.categoryId)
                  ? localizedCategoryName(
                      categories.find((c) => String(c.id) === form.categoryId)!,
                      i18n.language,
                    )
                  : "—"}
                {form.brand ? ` · ${form.brand}` : ""}
                {form.oemNumber ? ` · OEM ${form.oemNumber}` : ""}
              </p>
              {form.description && <p className="mt-2 text-sm text-muted-foreground">{form.description}</p>}
              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => setPreview(false)}
                  className="flex-1 rounded-xl border py-3 text-sm font-bold"
                >
                  {t("common.edit", { defaultValue: "Edit" })}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void saveAndPublish()}
                  className="flex-1 rounded-xl bg-[#0B3929] py-3 text-sm font-extrabold text-white disabled:opacity-60"
                  data-testid="autoparts-publish-product"
                >
                  {busy
                    ? t("common.loading", { defaultValue: "…" })
                    : t("autoparts.publishProduct", { defaultValue: "Publish Product" })}
                </button>
              </div>
            </div>
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
