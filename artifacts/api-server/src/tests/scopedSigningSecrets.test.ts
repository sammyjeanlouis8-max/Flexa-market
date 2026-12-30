import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash, createHmac, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

let session: string;
let jwtKey: string;
let uploadKey: string;
let videoKey: string;

beforeEach(() => {
  session = randomBytes(32).toString("hex");
  jwtKey = randomBytes(32).toString("hex");
  uploadKey = randomBytes(32).toString("hex");
  videoKey = randomBytes(32).toString("hex");
  vi.stubEnv("SESSION_SECRET", session);
  vi.stubEnv("FLEXA_JWT_SIGNING_SECRET", undefined);
  vi.stubEnv("FLEXA_UPLOAD_TOKEN_SECRET", undefined);
  vi.stubEnv("FLEXA_VIDEO_PROOF_SECRET", undefined);
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const hmac = (payload: string, key: string) => createHmac("sha256", key).update(payload).digest("base64url");
const uploadInput = {
  contentType: "image/jpeg",
  expectedBytes: 128,
  maxBytes: 1024,
  purpose: "generic" as const,
  ownerId: 7,
};

describe("optional signing-key separation", () => {
  it("keeps existing SESSION_SECRET-only JWT and legacy password behavior", async () => {
    const auth = await import("../lib/auth");
    const existing = jwt.sign({ userId: 42 }, session, { expiresIn: "1h" });
    expect(auth.verifyToken(existing)?.userId).toBe(42);
    const hash = createHash("sha256").update("sample-password" + session).digest("hex");
    expect(auth.verifyPassword("sample-password", hash)).toBe(true);
  });

  it("uses the scoped JWT secret without changing the legacy password salt", async () => {
    vi.stubEnv("FLEXA_JWT_SIGNING_SECRET", jwtKey);
    const auth = await import("../lib/auth");
    const token = auth.generateToken(42);
    expect(jwt.verify(token, jwtKey)).toMatchObject({ userId: 42 });
    expect(() => jwt.verify(token, session)).toThrow();
    const phoneToken = auth.generatePhoneToken("+15550100000", "US");
    expect(auth.verifyPhoneToken(phoneToken)).toMatchObject({ phone: "+15550100000", country: "US" });
    const hash = createHash("sha256").update("sample-password" + session).digest("hex");
    expect(auth.verifyPassword("sample-password", hash)).toBe(true);
  });

  it("preserves the fallback HMAC signatures for existing uploads and video proofs", async () => {
    const upload = await import("../lib/uploadProxyTokens");
    const video = await import("../lib/boostVideoAsset");
    const token = upload.issueUploadProxyToken(uploadInput).token;
    const proof = video.createVideoAssetProof("uploads/videos/example.mp4", 7);
    for (const value of [token, proof]) {
      const [payload, signature] = value.split(".");
      expect(signature).toBe(hmac(payload, session));
    }
    expect(upload.peekUploadProxyToken(token)?.ownerId).toBe(7);
    expect(video.parseAndVerifyProof(proof)?.ownerId).toBe(7);
  });

  it("uses independent upload and video proof keys when configured", async () => {
    vi.stubEnv("FLEXA_UPLOAD_TOKEN_SECRET", uploadKey);
    vi.stubEnv("FLEXA_VIDEO_PROOF_SECRET", videoKey);
    const upload = await import("../lib/uploadProxyTokens");
    const video = await import("../lib/boostVideoAsset");
    const token = upload.issueUploadProxyToken(uploadInput).token;
    const proof = video.createVideoAssetProof("uploads/videos/example.mp4", 7);
    const [uploadPayload, uploadSignature] = token.split(".");
    const [videoPayload, videoSignature] = proof.split(".");
    expect(uploadSignature).toBe(hmac(uploadPayload, uploadKey));
    expect(videoSignature).toBe(hmac(videoPayload, videoKey));
    expect(video.parseAndVerifyProof(`${videoPayload}.${hmac(videoPayload, uploadKey)}`)).toBeNull();
    expect(upload.peekUploadProxyToken(`${uploadPayload}.${hmac(uploadPayload, videoKey)}`)).toBeNull();
    expect(upload.peekUploadProxyToken(token)?.ownerId).toBe(7);
    expect(video.parseAndVerifyProof(proof)?.ownerId).toBe(7);
  });
});
