import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESKTOP_IMAGE_MIME_TYPES, sniffImageMime, validateDesktopImageFile } from "./desktopMedia";

const root = join(dirname(fileURLToPath(import.meta.url)));

describe("desktop file picker architecture", () => {
  it("openDesktopFilePicker never sets capture", () => {
    const src = readFileSync(join(root, "desktopFilePicker.ts"), "utf8");
    assert.match(src, /removeAttribute\("capture"\)/);
    assert.doesNotMatch(src, /capture\s*=\s*["']environment["']/);
  });

  it("sniffs JPEG magic bytes", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
    const file = new File([bytes], "a.jpg", { type: "application/octet-stream" });
    assert.equal(await sniffImageMime(file), "image/jpeg");
  });

  it("rejects empty and oversized files", async () => {
    const empty = new File([], "empty.jpg", { type: "image/jpeg" });
    assert.equal((await validateDesktopImageFile(empty)).ok, false);

    const huge = new File([new Uint8Array(2 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" });
    // Patch size via Object.defineProperty — File.size is readonly from constructor length above.
    const result = await validateDesktopImageFile(huge, { maxSizeMB: 1 });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "FILE_TOO_LARGE");
  });

  it("allow-lists desktop image MIME types", () => {
    assert.deepEqual([...DESKTOP_IMAGE_MIME_TYPES], [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif",
    ]);
  });

  it("WasabiPhotoField uses a single Choose photo CTA (no Capture)", () => {
    const src = readFileSync(
      join(root, "../components/media/WasabiPhotoField.tsx"),
      "utf8",
    );
    assert.match(src, /prefersDesktopFilePicker/);
    assert.match(src, /openDesktopFilePicker/);
    assert.match(src, /Choose photo/);
    assert.doesNotMatch(src, /wasabi-photo-capture/);
    assert.doesNotMatch(src, /capture="environment"/);
  });
});
