import type { Request, Response } from "express";
import multer from "multer";
import { uploadToStorage } from "./storage";
import { getSignedStreamUrl, isConfigured as wasabiConfigured } from "./wasabi";
import { db, beautyAuditLogsTable, beautyIdentityVerificationsTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { hasRole } from "../middlewares/auth";

export const BEAUTY_IDV_KEY_PREFIX = "beauty-idv";

export const beautyDocUpload = multer({
  storage: multer.memoryStorage(),
  // Identity uploads send front + optional back + selfie.
  limits: { fileSize: 12 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const raw = String(file.mimetype || "").toLowerCase().replace("image/jpg", "image/jpeg");
    const ok =
      !raw ||
      raw === "application/octet-stream" ||
      ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(raw);
    if (ok) cb(null, true);
    else cb(new Error("Unsupported file type"));
  },
});

/** Accept only storage keys under beauty-idv/{userId}/ — never trust arbitrary client paths. */
export function assertOwnedBeautyIdvKey(userId: number, raw: string | null | undefined): string | null {
  const key = String(raw || "").trim();
  if (!key || key.includes("..")) return null;
  const prefix = `${BEAUTY_IDV_KEY_PREFIX}/${userId}/`;
  if (!key.startsWith(prefix)) return null;
  return key;
}

export async function uploadBeautyIdentityDoc(userId: number, buffer: Buffer, mimetype: string) {
  const prefix = `${BEAUTY_IDV_KEY_PREFIX}/${userId}`;
  const result = await uploadToStorage(buffer, mimetype, prefix);
  const key =
    (result.key && result.key.startsWith(`${BEAUTY_IDV_KEY_PREFIX}/${userId}/`) && result.key)
    || (typeof result.url === "string" && result.url.includes(`${BEAUTY_IDV_KEY_PREFIX}/${userId}/`)
      ? `${BEAUTY_IDV_KEY_PREFIX}/${userId}/` + result.url.split(`${BEAUTY_IDV_KEY_PREFIX}/${userId}/`).pop()!.split("?")[0]
      : null);
  if (key) {
    return {
      key,
      url: `/api/beauty/identity/document?key=${encodeURIComponent(key)}`,
      backend: result.backend,
    };
  }
  return { key: null as string | null, url: result.url, backend: result.backend };
}

export async function userCanAccessBeautyDocKey(req: Request, key: string): Promise<boolean> {
  if (!key.startsWith(`${BEAUTY_IDV_KEY_PREFIX}/`)) return false;
  const ownerId = Number(key.split("/")[1]);
  if (!Number.isFinite(ownerId) || ownerId <= 0) return false;
  const userId = req.userId;
  if (!userId) return false;
  if (userId === ownerId) return true;
  return hasRole(req.user, "moderator");
}

export async function serveBeautyIdentityDocument(req: Request, res: Response): Promise<void> {
  const key = String(req.query.key || "").trim();
  if (!key || key.includes("..") || !key.startsWith(`${BEAUTY_IDV_KEY_PREFIX}/`)) {
    res.status(400).json({ error: "Invalid document key" });
    return;
  }
  if (!(await userCanAccessBeautyDocKey(req, key))) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  try {
    if (hasRole(req.user, "moderator") && req.userId) {
      await db.insert(beautyAuditLogsTable).values({
        actorId: req.userId,
        action: "view_identity_document",
        meta: { accessedDocumentKey: key },
      });
    }
  } catch {
    /* audit failure should not block authorized access */
  }

  try {
    // Identity documents must never be served via durable public Wasabi URLs.
    if (!wasabiConfigured()) {
      res.status(503).json({
        error: "Private document storage is not configured",
        code: "IDV_PRIVATE_STORAGE_UNAVAILABLE",
      });
      return;
    }
    const signed = await getSignedStreamUrl(key, 60 * 15);
    res.redirect(302, signed);
  } catch (err: any) {
    req.log?.error?.({ err }, "beauty identity document serve failed");
    res.status(500).json({ error: "Could not open document" });
  }
}

/** Strip private keys from any identity verification row before client JSON. */
export function publicIdentityStatus(row: typeof beautyIdentityVerificationsTable.$inferSelect | null) {
  if (!row) return null;
  return {
    id: row.id,
    businessId: row.businessId,
    status: row.status,
    documentType: row.documentType,
    legalName: row.legalName,
    countryOfResidence: row.countryOfResidence,
    documentIssuingCountry: row.documentIssuingCountry,
    rejectionReason: row.rejectionReason,
    reusedMarketKyc: row.reusedMarketKyc,
    submittedAt: row.createdAt.toISOString(),
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
  };
}

export async function latestIdentityForBusiness(businessId: number) {
  const [row] = await db
    .select()
    .from(beautyIdentityVerificationsTable)
    .where(eq(beautyIdentityVerificationsTable.businessId, businessId))
    .orderBy(desc(beautyIdentityVerificationsTable.createdAt))
    .limit(1);
  return row ?? null;
}