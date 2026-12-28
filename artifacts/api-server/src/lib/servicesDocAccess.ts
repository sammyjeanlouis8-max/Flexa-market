import type { Request, Response } from "express";
import multer from "multer";
import { uploadToStorage } from "./storage";
import { getSignedStreamUrl, isConfigured as wasabiConfigured } from "./wasabi";
import { db, servicesAuditLogsTable, servicesIdentityVerificationsTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { hasRole } from "../middlewares/auth";

export const SERVICES_IDV_PREFIX = "services-idv";

export const servicesDocUpload = multer({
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

/** Reject arbitrary storage keys — must be services-idv/{userId}/... */
export function assertOwnedServicesIdvKey(userId: number, key: string, field: string): string {
  const trimmed = String(key || "").trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("\\")) {
    throw Object.assign(new Error(`Invalid ${field}`), { status: 400, code: "IDV_KEY_INVALID" });
  }
  const prefix = `${SERVICES_IDV_PREFIX}/${userId}/`;
  if (!trimmed.startsWith(prefix)) {
    throw Object.assign(new Error(`${field} must be owned storage under ${prefix}`), {
      status: 403,
      code: "IDV_KEY_FORBIDDEN",
    });
  }
  if (trimmed.length > 500) {
    throw Object.assign(new Error(`${field} too long`), { status: 400, code: "IDV_KEY_INVALID" });
  }
  return trimmed;
}

export async function uploadServicesIdentityDoc(userId: number, buffer: Buffer, mimetype: string) {
  const prefix = `${SERVICES_IDV_PREFIX}/${userId}`;
  const result = await uploadToStorage(buffer, mimetype, prefix);
  const key =
    (result.key && result.key.startsWith(`${prefix}/`) && result.key) ||
    (typeof result.url === "string" && result.url.includes(`${prefix}/`)
      ? `${prefix}/` + result.url.split(`${prefix}/`).pop()!.split("?")[0]
      : null);
  if (key) {
    return {
      key,
      url: `/api/services/identity/document?key=${encodeURIComponent(key)}`,
      backend: result.backend,
    };
  }
  return { key: null as string | null, url: result.url, backend: result.backend };
}

export async function userCanAccessServicesDocKey(req: Request, key: string): Promise<boolean> {
  if (!key.startsWith(`${SERVICES_IDV_PREFIX}/`)) return false;
  const ownerId = Number(key.split("/")[1]);
  if (!Number.isFinite(ownerId) || ownerId <= 0) return false;
  const userId = req.userId;
  if (!userId) return false;
  if (userId === ownerId) return true;
  return hasRole(req.user, "moderator");
}

export async function serveServicesIdentityDocument(req: Request, res: Response): Promise<void> {
  const key = String(req.query.key || "").trim();
  if (!key || key.includes("..") || !key.startsWith(`${SERVICES_IDV_PREFIX}/`)) {
    res.status(400).json({ error: "Invalid document key" });
    return;
  }
  if (!(await userCanAccessServicesDocKey(req, key))) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  try {
    if (hasRole(req.user, "moderator") && req.userId) {
      await db.insert(servicesAuditLogsTable).values({
        actorId: req.userId,
        action: "view_identity_document",
        entityType: "identity_document",
        meta: { keyHint: key.slice(0, 40) },
      });
    }
  } catch {
    /* audit failure should not block authorized access */
  }

  try {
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
    req.log?.error?.({ err }, "services identity document serve failed");
    res.status(500).json({ error: "Could not open document" });
  }
}

export function publicServicesIdentityStatus(
  row: typeof servicesIdentityVerificationsTable.$inferSelect | null,
) {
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

export async function latestServicesIdentityForBusiness(businessId: number) {
  const [row] = await db
    .select()
    .from(servicesIdentityVerificationsTable)
    .where(eq(servicesIdentityVerificationsTable.businessId, businessId))
    .orderBy(desc(servicesIdentityVerificationsTable.createdAt))
    .limit(1);
  return row ?? null;
}
