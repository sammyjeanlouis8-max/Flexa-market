/**
 * Shared Wasabi photo upload for publication forms (Beauty, Services, Wholesale, Digital, etc.).
 * Reuses @workspace/object-storage-web — no URL paste, no duplicate upload stack.
 * Desktop Web: OS file picker only (no Capture / no getUserMedia).
 */
import { useRef, useState } from "react";
import { Camera, ImagePlus, Trash2, Upload } from "lucide-react";
import { useUpload } from "@workspace/object-storage-web";
import { prefersDesktopFilePicker } from "@/lib/desktopMedia";
import { openDesktopFilePicker } from "@/lib/desktopFilePicker";

function storageUrl(objectPath: string, fallbackUrl?: string): string {
  if (fallbackUrl) return fallbackUrl;
  const raw = (objectPath || "").trim();
  if (!raw) return "";
  if (raw.startsWith("http://") || raw.startsWith("https://") || raw.startsWith("/")) return raw;
  return `/api/storage/objects/${raw}`;
}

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
    return new File([blob], file.name.replace(/\.\w+$/, ".jpg") || "photo.jpg", {
      type: "image/jpeg",
    });
  } catch {
    return file;
  }
}

export type WasabiPhotoFieldProps = {
  value: string[];
  onChange: (urls: string[]) => void;
  max?: number;
  label?: string;
  required?: boolean;
  /** Tailwind-friendly primary button classes */
  primaryClassName?: string;
  outlineClassName?: string;
};

export function WasabiPhotoField({
  value,
  onChange,
  max = 8,
  label = "Photos",
  required = false,
  primaryClassName = "bg-[#0B3929] text-white",
  outlineClassName = "border border-border bg-white text-foreground",
}: WasabiPhotoFieldProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const desktopPicker = prefersDesktopFilePicker();
  const { uploadFile } = useUpload({
    basePath: "/api/storage",
    throwOnError: true,
  });

  async function uploadFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList).slice(0, Math.max(0, max - value.length));
    if (!files.length) return;
    setError(null);
    for (let i = 0; i < files.length; i++) {
      setProgress(`Uploading ${i + 1}/${files.length}…`);
      try {
        const file = await compressImageFile(files[i]);
        const result = (await uploadFile(file)) as {
          objectPath?: string;
          url?: string;
        } | null;
        const url = storageUrl(result?.objectPath || "", result?.url);
        if (!url) throw new Error("Upload returned no URL");
        onChange([...value, url].slice(0, max));
        // refresh value for next iteration in loop — parent state may lag
        value = [...value, url].slice(0, max);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Photo upload failed. Retry.");
        break;
      }
    }
    setProgress(null);
  }

  async function openDesktopUpload() {
    try {
      const picked = await openDesktopFilePicker({
        multiple: max > 1,
        maxFiles: Math.max(1, max - value.length),
        maxSizeMB: 10,
      });
      if (picked.length) void uploadFiles(picked);
    } catch (err) {
      const code = err instanceof Error ? err.message : "FILE_PICKER_FAILED";
      setError(
        code === "FILE_TOO_LARGE"
          ? "File too large (max 10 MB)."
          : code === "INVALID_FILE_TYPE"
            ? "Use JPG, PNG, WebP or AVIF."
            : code === "FILE_LIMIT_EXCEEDED"
              ? "Too many files selected."
              : "Could not open file picker.",
      );
    }
  }

  function openUpload() {
    if (desktopPicker) {
      void openDesktopUpload();
      return;
    }
    fileRef.current?.click();
  }

  return (
    <div className="space-y-2" data-testid="wasabi-photo-field">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-muted-foreground">
          {label}
          {required ? " *" : ""}
        </p>
        <span className="text-[11px] text-muted-foreground">
          {value.length}/{max}
        </span>
      </div>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map((url) => (
            <div
              key={url}
              className="relative h-20 w-20 overflow-hidden rounded-xl border bg-muted"
            >
              <img src={url} alt="" className="h-full w-full object-cover" />
              <button
                type="button"
                className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                aria-label="Remove photo"
                onClick={() => onChange(value.filter((u) => u !== url))}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!desktopPicker && (
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-bold ${primaryClassName}`}
            data-testid="wasabi-photo-capture"
          >
            <Camera className="h-3.5 w-3.5" />
            Capture
          </button>
        )}
        <button
          type="button"
          onClick={openUpload}
          className={`inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-bold ${desktopPicker ? primaryClassName : outlineClassName}`}
          data-testid="wasabi-photo-upload"
        >
          <ImagePlus className="h-3.5 w-3.5" />
          {desktopPicker ? "Choose files" : "Upload photo"}
        </button>
        {error && (
          <button
            type="button"
            onClick={openUpload}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
          >
            <Upload className="h-3.5 w-3.5" />
            Retry upload
          </button>
        )}
      </div>
      {progress && <p className="text-xs font-medium text-emerald-700">{progress}</p>}
      {error && (
        <p className="text-xs font-semibold text-red-600" role="alert">
          {error}
        </p>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        multiple={max > 1}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {!desktopPicker && (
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
    </div>
  );
}
