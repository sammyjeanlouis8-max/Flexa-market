import type { Request, Response } from "express";
import multer from "multer";
import { uploadToStorage } from "./storage";
import { getSignedStreamUrl, isConfigured as wasabiConfigured } from "./wasabi";
import { getRole } from "../middlewares/auth";

const PREFIX = "seller-idv";

export const sellerDocUpload = multer({
  storage: multer.memoryStorage(),
  // Seller IDV can attach multiple document images in one request.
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

export async function uploadSellerPrivateDoc(userId: number, buffer: Buffer, mimetype: string, kind: string) {
  const prefix = `${PREFIX}/${userId}/${kind}`;
  const result = await uploadToStorage(buffer, mimetype, prefix);
  const key =
    (result.key && result.key.startsWith(`${PREFIX}/${userId}/`) && result.key) ||
    (typeof result.url === "string" && result.url.includes(`${PREFIX}/${userId}/`)
      ? `${PREFIX}/${userId}/` + result.url.split(`${PREFIX}/${userId}/`).pop()!.split("?")[0]
      : null);
  if (key) {
    return {
      key,
      url: `/api/seller-verification/documents/file?key=${encodeURIComponent(key)}`,
      backend: result.backend,
    };
  }
  return { key: null as string | null, url: result.url, backend: result.backend };
}

export async function userCanAccessSellerDocKey(req: Request, key: string): Promise<boolean> {
  if (!key.startsWith(`${PREFIX}/`)) return false;
  const ownerId = Number(key.split("/")[1]);
  if (!Number.isFinite(ownerId) || ownerId <= 0) return false;
  const userId = req.userId;
  if (!userId) return false;
  if (userId === ownerId) return true;
  return getRole(req.user) === "superadmin";
}

export async function serveSellerPrivateDocument(req: Request, res: Response): Promise<void> {
  const key = String(req.query.key || "").trim();
  if (!key || key.includes("..") || !key.startsWith(`${PREFIX}/`)) {
    res.status(400).json({ error: "Invalid document key" });
    return;
  }
  if (!(await userCanAccessSellerDocKey(req, key))) {
    res.status(403).json({ error: "Forbidden" });
    return;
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
    req.log?.error?.({ err }, "seller verification document serve failed");
    res.status(500).json({ error: "Could not open document" });
  }
}

export function publicSellerProfile(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    entityType: row.entityType,
    legalFullName: row.legalFullName,
    dateOfBirth: row.dateOfBirth,
    phone: row.phone,
    email: row.email,
    countryOfResidence: row.countryOfResidence,
    countryCode: row.countryCode,
    tradeName: row.tradeName,
    businessAddress: row.businessAddress,
    latitude: row.latitude,
    longitude: row.longitude,
    idDocumentType: row.idDocumentType,
    hasIdDocument: !!row.idDocumentKey,
    hasSelfie: !!row.selfieKey,
    reusedMarketKyc: !!row.reusedMarketKyc,
    termsAcceptedAt: row.termsAcceptedAt?.toISOString?.() ?? row.termsAcceptedAt ?? null,
    commercialActivityConfirmedAt:
      row.commercialActivityConfirmedAt?.toISOString?.() ?? row.commercialActivityConfirmedAt ?? null,
    identityStatus: row.identityStatus,
    identityRejectionReason: row.identityRejectionReason,
    businessStatus: row.businessStatus,
    businessSkippedAt: row.businessSkippedAt?.toISOString?.() ?? row.businessSkippedAt ?? null,
    badges: {
      identityVerified: row.identityStatus === "verified",
      businessVerified: row.businessStatus === "verified",
    },
    createdAt: row.createdAt?.toISOString?.() ?? row.createdAt,
    updatedAt: row.updatedAt?.toISOString?.() ?? row.updatedAt,
  };
}

export function yearsOld(dob: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || "").trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const birth = new Date(Date.UTC(y, mo - 1, d));
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  // Reject future dates explicitly (invalid DOB).
  if (birth.getTime() > Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) {
    return -1;
  }
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const md = now.getUTCMonth() - birth.getUTCMonth();
  if (md < 0 || (md === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

/** Parse DOB validation outcome for API clients. */
export function validateDateOfBirth(dob: string, minAge = 18): "ok" | "invalid" | "future" | "underage" {
  const age = yearsOld(dob);
  if (age == null) return "invalid";
  if (age < 0) return "future";
  if (age < minAge) return "underage";
  return "ok";
}
