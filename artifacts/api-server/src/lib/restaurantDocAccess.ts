import type { Request, Response } from "express";
import multer from "multer";
import {storeModuleEvidence} from "./identityRetention";
import { getSignedStreamUrl, privateIdentityStorage as wasabiConfigured } from "./wasabi";
import { db, restaurantIdentityVerificationsTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { getRole } from "../middlewares/auth";

export const restaurantDocUpload = multer({
  storage: multer.memoryStorage(),
  // Front + optional back + selfie (3). Keep headroom for retries.
  limits: { fileSize: 12 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const raw = String(file.mimetype || "").toLowerCase().replace("image/jpg", "image/jpeg");
    // RN multipart sometimes omits/mislabels MIME — magic-byte check runs after.
    const ok =
      !raw ||
      raw === "application/octet-stream" ||
      ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(raw);
    if (ok) cb(null, true);
    else cb(new Error("Unsupported file type"));
  },
});

export async function uploadRestaurantIdentityDoc(userId: number, buffer: Buffer, mimetype: string) {
  const prefix = `restaurant-idv/${userId}`;
  const key=await storeModuleEvidence(userId,prefix,buffer,mimetype);
  return {key,url:`/api/restaurants/identity/document?key=${encodeURIComponent(key)}`,backend:"wasabi" as const};
}

export async function userCanAccessRestaurantDocKey(req: Request, key: string): Promise<boolean> {
  if (!key.startsWith("restaurant-idv/")) return false;
  const ownerId = Number(key.split("/")[1]);
  if (!Number.isFinite(ownerId) || ownerId <= 0) return false;
  const userId = req.userId;
  if (!userId) return false;
  if (userId === ownerId) return false;
  return getRole(req.user) === "superadmin" || getRole(req.user)==="admin";
}

export async function serveRestaurantIdentityDocument(req: Request, res: Response): Promise<void> {
  const key = String(req.query.key || "").trim();
  if (!key || key.includes("..") || !key.startsWith("restaurant-idv/")) {
    res.status(400).json({ error: "Invalid document key" });
    return;
  }
  if (!(await userCanAccessRestaurantDocKey(req, key))) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  try {
    if (!wasabiConfigured()) {
      res.status(503).json({
        error: "Private document storage is not configured",
        code: "IDV_PRIVATE_STORAGE_UNAVAILABLE",
      });
      return;
    }
    const signed = await getSignedStreamUrl(key, 90);
    res.redirect(302, signed);
  } catch {
    res.status(500).json({ error: "Could not open document" });
  }
}

/** Strip private keys from any identity verification row before client JSON. */
export function publicIdentityStatus(row: typeof restaurantIdentityVerificationsTable.$inferSelect | null) {
  if (!row) return null;
  return {
    id: row.id,
    restaurantId: row.restaurantId,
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

export async function latestIdentityForRestaurant(restaurantId: number) {
  const [row] = await db
    .select()
    .from(restaurantIdentityVerificationsTable)
    .where(eq(restaurantIdentityVerificationsTable.restaurantId, restaurantId))
    .orderBy(desc(restaurantIdentityVerificationsTable.createdAt))
    .limit(1);
  return row ?? null;
}
