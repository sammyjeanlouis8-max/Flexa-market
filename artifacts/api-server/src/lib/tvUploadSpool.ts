import multer from "multer";
import { tmpdir } from "node:os";
import { rm } from "node:fs/promises";

export const MAX_TV_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024;

/** Existing size limit, but store multipart file bytes on disk instead of RAM. */
export function createTvUploadSpool(directory = tmpdir(), maxBytes = MAX_TV_UPLOAD_BYTES) {
  return multer({ dest: directory, limits: { fileSize: maxBytes, files: 1 } });
}

/** Remove the caller-owned temporary file on success and failure. */
export async function withTvSpoolFile<T>(
  path: string,
  operation: () => Promise<T>,
  onCleanupError: (error: unknown) => void,
): Promise<T> {
  try {
    return await operation();
  } finally {
    try {
      await rm(path, { force: true });
    } catch (error) {
      onCleanupError(error);
    }
  }
}
