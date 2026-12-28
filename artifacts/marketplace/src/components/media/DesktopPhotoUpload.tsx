import { useEffect, useRef, useState } from "react";
import { ImagePlus, Upload, X } from "lucide-react";
import { DESKTOP_IMAGE_MIME_TYPES, validateDesktopImageFile } from "@/lib/desktopMedia";
import "./desktop-photo-upload.css";

interface Props {
  files: File[];
  onChange: (files: File[]) => void;
  t: (key: string, options?: { defaultValue?: string }) => string;
  multiple?: boolean;
  maxFiles?: number;
  maxSizeMB?: number;
  disabled?: boolean;
}

export default function DesktopPhotoUpload({
  files,
  onChange,
  t,
  multiple = true,
  maxFiles = 10,
  maxSizeMB = 10,
  disabled = false,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [files]);

  async function validateAndAdd(incoming: File[]) {
    if (disabled || !incoming.length) return;
    setError("");

    const accepted: File[] = [];
    for (const file of incoming) {
      const result = await validateDesktopImageFile(file, {
        maxSizeMB,
        allowedMimeTypes: DESKTOP_IMAGE_MIME_TYPES,
      });
      if (!result.ok) {
        const key =
          result.code === "EMPTY_FILE"
            ? "upload.emptyFile"
            : result.code === "FILE_TOO_LARGE"
              ? "upload.fileTooLarge"
              : result.code === "FILE_LIMIT_EXCEEDED"
                ? "upload.fileLimitExceeded"
                : "upload.invalidImageType";
        setError(t(key, { defaultValue: result.code }));
        return;
      }
      accepted.push(file);
    }

    if (!multiple) {
      onChange(accepted.slice(0, 1));
      return;
    }

    const combined = [...files];
    for (const file of accepted) {
      const duplicate = combined.some(
        (existing) =>
          existing.name === file.name
          && existing.size === file.size
          && existing.lastModified === file.lastModified,
      );
      if (!duplicate) combined.push(file);
    }

    if (combined.length > maxFiles) {
      setError(t("upload.fileLimitExceeded", { defaultValue: "Too many files selected." }));
      return;
    }

    onChange(combined);
  }

  function removePhoto(index: number) {
    if (disabled) return;
    onChange(files.filter((_, position) => position !== index));
  }

  function openFiles() {
    if (disabled) return;
    inputRef.current?.click();
  }

  return (
    <div className="fm-photo-upload" data-testid="desktop-photo-upload">
      <input
        ref={inputRef}
        type="file"
        accept={DESKTOP_IMAGE_MIME_TYPES.join(",")}
        multiple={multiple}
        disabled={disabled}
        hidden
        // Never activate the desktop camera.
        onChange={(event) => {
          void validateAndAdd(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />

      <div
        className={`fm-upload-zone ${dragging ? "dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void validateAndAdd(Array.from(event.dataTransfer.files));
        }}
      >
        <ImagePlus size={28} />
        <strong>{t("upload.addPhotos", { defaultValue: "Add photos" })}</strong>
        <span>{t("upload.dragAndDrop", { defaultValue: "Drag and drop images here" })}</span>
        <button
          type="button"
          className="fm-upload-button"
          disabled={disabled}
          data-testid="desktop-choose-files"
          onClick={openFiles}
        >
          <Upload size={15} />
          {t("upload.chooseFiles", { defaultValue: "Choose files" })}
        </button>
        <small>JPG, PNG, WebP, AVIF · {maxSizeMB} MB</small>
      </div>

      {error ? (
        <div role="alert" className="fm-upload-error">
          {error}
        </div>
      ) : null}

      <div className="fm-photo-grid">
        {files.map((file, index) => (
          <div
            className="fm-photo-preview"
            key={`${file.name}-${file.lastModified}-${index}`}
          >
            <img src={previews[index]} alt={file.name} />
            <button
              type="button"
              className="fm-remove-photo"
              disabled={disabled}
              aria-label={t("upload.removePhoto", { defaultValue: "Remove photo" })}
              onClick={() => removePhoto(index)}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>

      {multiple ? (
        <small className="fm-upload-counter">
          {files.length} / {maxFiles}
        </small>
      ) : null}
    </div>
  );
}
