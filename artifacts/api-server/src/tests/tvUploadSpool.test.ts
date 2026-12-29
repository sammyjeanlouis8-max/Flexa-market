import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import type { Readable } from "node:stream";
import { createTvUploadSpool, MAX_TV_UPLOAD_BYTES, withTvSpoolFile } from "../lib/tvUploadSpool";

const mocks = vi.hoisted(() => ({
  wasabiConfigured: vi.fn(),
  uploadMediaStream: vi.fn(),
  uploadMedia: vi.fn(),
  uploadStreamById: vi.fn(),
}));
vi.mock("../lib/wasabi", () => ({
  isConfigured: mocks.wasabiConfigured,
  uploadMedia: mocks.uploadMedia,
  uploadMediaStream: mocks.uploadMediaStream,
}));
vi.mock("../lib/objectStorage", () => ({
  ObjectStorageService: class {
    uploadStreamById = mocks.uploadStreamById;
  },
}));
import { uploadFileToStorage } from "../lib/storage";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "flexa-tv-test-"));
  vi.clearAllMocks();
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function collect(stream: Readable) {
  const parts: Buffer[] = [];
  for await (const chunk of stream) parts.push(Buffer.from(chunk));
  return Buffer.concat(parts);
}

async function withUploadServer(maxBytes: number, run: (url: string) => Promise<void>) {
  const app = express();
  app.post("/upload", createTvUploadSpool(directory, maxBytes).single("video"), async (req, res) => {
    if (!req.file) return void res.status(400).json({ error: "missing file" });
    const file = req.file;
    await withTvSpoolFile(file.path, async () => {
      const bytes = await readFile(file.path);
      res.json({ size: file.size, body: bytes.toString(), memoryBuffer: Boolean(file.buffer) });
    }, () => { throw new Error("cleanup failed"); });
  });
  app.use((error: { code?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 500).json({ code: error.code });
  });
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected local port");
    await run(`http://127.0.0.1:${address.port}/upload`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
}
function form(body: string) {
  const data = new FormData();
  data.append("video", new Blob([body], { type: "video/mp4" }), "video.mp4");
  return data;
}

describe("disk-spooled TV upload", () => {
  it("preserves the existing size limit and receives a disk file instead of a memory buffer", async () => {
    expect(MAX_TV_UPLOAD_BYTES).toBe(4 * 1024 * 1024 * 1024);
    await withUploadServer(128, async (url) => {
      const response = await fetch(url, { method: "POST", body: form("video data") });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ size: 10, body: "video data", memoryBuffer: false });
    });
    await vi.waitFor(async () => expect(await readdir(directory)).toEqual([]));
  });

  it("rejects over-limit files and removes the partial spool", async () => {
    await withUploadServer(4, async (url) => {
      const response = await fetch(url, { method: "POST", body: form("too long") });
      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({ code: "LIMIT_FILE_SIZE" });
    });
    expect(await readdir(directory)).toEqual([]);
  });

  it("removes the spool even when storage fails", async () => {
    const file = join(directory, "failure");
    await writeFile(file, "bytes");
    const cleanupError = vi.fn();
    await expect(withTvSpoolFile(file, async () => { throw new Error("upload error"); }, cleanupError)).rejects.toThrow("upload error");
    expect(await readdir(directory)).toEqual([]);
    expect(cleanupError).not.toHaveBeenCalled();
  });

  it("streams the file to Wasabi and preserves the video proxy URL", async () => {
    const file = join(directory, "wasabi");
    await writeFile(file, "bytes");
    mocks.wasabiConfigured.mockReturnValue(true);
    mocks.uploadMediaStream.mockImplementation(async (stream: Readable, bytes: number, mime: string, prefix: string) => {
      expect(await collect(stream)).toEqual(Buffer.from("bytes"));
      expect(bytes).toBe(5);
      expect(mime).toBe("video/mp4");
      expect(prefix).toBe("tv-videos");
      return { key: "tv-videos/example.mp4" };
    });
    expect(await uploadFileToStorage(file, 5, "video/mp4", "tv-videos")).toEqual({
      backend: "wasabi", key: "tv-videos/example.mp4", url: "/api/storage/video-stream?key=tv-videos%2Fexample.mp4",
    });
    expect(mocks.uploadMedia).not.toHaveBeenCalled();
  });

  it("uses the existing development storage streaming fallback", async () => {
    const file = join(directory, "fallback");
    await writeFile(file, "bytes");
    mocks.wasabiConfigured.mockReturnValue(false);
    mocks.uploadStreamById.mockImplementation(async (id: string, stream: Readable, mime: string) => {
      expect(await collect(stream)).toEqual(Buffer.from("bytes"));
      expect(mime).toBe("video/mp4");
      expect(id).toMatch(/^tv-videos\//);
      return "/objects/uploads/" + id;
    });
    const result = await uploadFileToStorage(file, 5, "video/mp4", "tv-videos");
    expect(result.backend).toBe("object-storage");
    expect(result.url).toBe("/objects/uploads/" + result.key);
    expect(mocks.uploadMediaStream).not.toHaveBeenCalled();
  });
});
