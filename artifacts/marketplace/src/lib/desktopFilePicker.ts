import {
  DESKTOP_IMAGE_MIME_TYPES,
  validateDesktopImageFile,
} from "@/lib/desktopMedia";

export interface FilePickerOptions {
  accept?: string;
  multiple?: boolean;
  maxFiles?: number;
  maxSizeMB?: number;
  allowedMimeTypes?: string[];
  /** When true, also verify magic bytes (default true). */
  sniffSignature?: boolean;
}

/**
 * Opens the OS file picker (Finder / File Explorer).
 * Never sets `capture` — desktop cameras must not activate for ordinary uploads.
 */
export function openDesktopFilePicker(
  options: FilePickerOptions = {},
): Promise<File[]> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") {
      reject(new Error("Browser required"));
      return;
    }

    const {
      accept = DESKTOP_IMAGE_MIME_TYPES.join(","),
      multiple = false,
      maxFiles = multiple ? 10 : 1,
      maxSizeMB = 10,
      allowedMimeTypes = [...DESKTOP_IMAGE_MIME_TYPES],
      sniffSignature = true,
    } = options;

    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    // Never activate the desktop camera.
    input.removeAttribute("capture");

    input.style.position = "fixed";
    input.style.left = "-9999px";
    input.style.opacity = "0";
    input.setAttribute("aria-hidden", "true");
    input.tabIndex = -1;

    let settled = false;

    function cleanup() {
      input.remove();
    }

    function finish(files: File[]) {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(files);
    }

    function fail(error: Error) {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    }

    input.addEventListener(
      "cancel",
      () => {
        finish([]);
      },
      { once: true },
    );

    input.addEventListener(
      "change",
      () => {
        const files = Array.from(input.files ?? []);
        if (!files.length) {
          finish([]);
          return;
        }

        if (files.length > maxFiles) {
          fail(new Error("FILE_LIMIT_EXCEEDED"));
          return;
        }

        void (async () => {
          for (const file of files) {
            if (sniffSignature) {
              const result = await validateDesktopImageFile(file, {
                maxSizeMB,
                allowedMimeTypes,
              });
              if (!result.ok) {
                fail(new Error(result.code));
                return;
              }
            } else {
              if (file.size === 0) {
                fail(new Error("EMPTY_FILE"));
                return;
              }
              if (file.size > maxSizeMB * 1024 * 1024) {
                fail(new Error("FILE_TOO_LARGE"));
                return;
              }
              if (!allowedMimeTypes.includes(file.type)) {
                fail(new Error("INVALID_FILE_TYPE"));
                return;
              }
            }
          }
          finish(files);
        })();
      },
      { once: true },
    );

    document.body.appendChild(input);

    try {
      input.click();
    } catch {
      fail(new Error("FILE_PICKER_FAILED"));
    }
  });
}
