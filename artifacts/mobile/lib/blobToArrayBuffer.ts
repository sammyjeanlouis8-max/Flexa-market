/**
 * Convert a Blob to ArrayBuffer on React Native / Hermes.
 * `Blob.prototype.arrayBuffer` is often missing — calling it throws
 * "undefined is not a function" during chunked video uploads.
 */
export async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  const maybe = blob as Blob & { arrayBuffer?: () => Promise<ArrayBuffer> };
  if (typeof maybe.arrayBuffer === "function") {
    try {
      return await maybe.arrayBuffer();
    } catch {
      // Fall through to FileReader (some RN builds ship a broken stub).
    }
  }

  if (typeof FileReader === "undefined") {
    throw new Error("Could not read video data on this device.");
  }

  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
        return;
      }
      reject(new Error("Could not read video chunk."));
    };
    reader.onerror = () => {
      reject(reader.error || new Error("Could not read video chunk."));
    };
    reader.readAsArrayBuffer(blob);
  });
}

/** Read a local file:// or content:// URI into a Blob without assuming Response.blob. */
export async function readLocalUriAsBlob(localUri: string): Promise<Blob> {
  const res = await fetch(localUri);
  if (typeof res.blob === "function") {
    try {
      return await res.blob();
    } catch {
      // Fall through.
    }
  }
  if (typeof res.arrayBuffer === "function") {
    const buf = await res.arrayBuffer();
    const type =
      (typeof res.headers?.get === "function" && res.headers.get("content-type")) ||
      "application/octet-stream";
    return new Blob([buf], { type });
  }
  throw new Error("Could not read video file.");
}
