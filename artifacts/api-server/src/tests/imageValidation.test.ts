import { describe, expect, it } from "vitest";
import {
  validateImageBuffer,
  AI_SCAN_MAX_BYTES,
  AI_SCAN_MAX_DIMENSION,
} from "../lib/imageValidation";

function pngWithDimensions(width: number, height: number): Buffer {
  // Minimal PNG: signature + IHDR chunk (length, type, data, crc stub)
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // color type RGB

  const chunk = Buffer.alloc(8 + 13 + 4);
  chunk.writeUInt32BE(13, 0);
  chunk.write("IHDR", 4, 4, "ascii");
  ihdrData.copy(chunk, 8);
  // CRC left as zeros — validation only reads dimensions, not CRC

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk,
  ]);
}

function gifHeader(width: number, height: number): Buffer {
  const buf = Buffer.alloc(10);
  buf.write("GIF89a", 0, 6, "ascii");
  buf.writeUInt16LE(width, 6);
  buf.writeUInt16LE(height, 8);
  return buf;
}

function jpegSof0(width: number, height: number): Buffer {
  // SOI + SOF0 segment with dimensions
  const sof = Buffer.alloc(2 + 2 + 6 + 3);
  // marker already counted separately; this is length+payload starting at offset 0 of segment body
  // We'll build: FF D8 FF C0 <len> <precision> <H> <W> <components...>
  const parts: Buffer[] = [];
  parts.push(Buffer.from([0xff, 0xd8])); // SOI
  const seg = Buffer.alloc(2 + 8);
  seg[0] = 0xff;
  seg[1] = 0xc0; // SOF0
  seg.writeUInt16BE(8, 2); // length
  seg[4] = 8; // precision
  seg.writeUInt16BE(height, 5);
  seg.writeUInt16BE(width, 7);
  seg[9] = 1; // components
  parts.push(seg);
  return Buffer.concat(parts);
}

function webpVp8x(width: number, height: number): Buffer {
  const buf = Buffer.alloc(30);
  buf.write("RIFF", 0, 4, "ascii");
  buf.writeUInt32LE(22, 4);
  buf.write("WEBP", 8, 4, "ascii");
  buf.write("VP8X", 12, 4, "ascii");
  buf.writeUInt32LE(10, 16);
  // canvas width-1 / height-1 as 24-bit LE at offsets 24 / 27
  const w = width - 1;
  const h = height - 1;
  buf[24] = w & 0xff;
  buf[25] = (w >> 8) & 0xff;
  buf[26] = (w >> 16) & 0xff;
  buf[27] = h & 0xff;
  buf[28] = (h >> 8) & 0xff;
  buf[29] = (h >> 16) & 0xff;
  return buf;
}

describe("validateImageBuffer — magic bytes", () => {
  it("accepts a valid PNG and reads dimensions", () => {
    const buf = pngWithDimensions(640, 480);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe("image/png");
      expect(result.width).toBe(640);
      expect(result.height).toBe(480);
    }
  });

  it("accepts GIF87a/GIF89a signatures", () => {
    const buf = gifHeader(100, 50);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe("image/gif");
      expect(result.width).toBe(100);
      expect(result.height).toBe(50);
    }
  });

  it("accepts JPEG SOF0 dimensions", () => {
    const buf = jpegSof0(320, 240);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe("image/jpeg");
      expect(result.width).toBe(320);
      expect(result.height).toBe(240);
    }
  });

  it("accepts WebP VP8X dimensions", () => {
    const buf = webpVp8x(800, 600);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.mime).toBe("image/webp");
      expect(result.width).toBe(800);
      expect(result.height).toBe(600);
    }
  });

  it("rejects buffers without a known magic signature", () => {
    const result = validateImageBuffer(Buffer.from("not-an-image"));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/unsupported|invalid/i);
    }
  });

  it("rejects empty buffers", () => {
    const result = validateImageBuffer(Buffer.alloc(0));
    expect(result.ok).toBe(false);
  });

  it("rejects oversized buffers", () => {
    // Use a fake JPEG header so we fail on size, not mime
    const header = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    const buf = Buffer.concat([header, Buffer.alloc(AI_SCAN_MAX_BYTES)]);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/10MB/i);
    }
  });

  it("rejects absurd PNG dimensions", () => {
    const buf = pngWithDimensions(AI_SCAN_MAX_DIMENSION + 1, 100);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/dimensions/i);
    }
  });

  it("rejects zero dimensions", () => {
    const buf = pngWithDimensions(0, 0);
    const result = validateImageBuffer(buf);
    expect(result.ok).toBe(false);
  });
});
