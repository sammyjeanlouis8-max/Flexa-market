import { db, driverApplicationsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import type { RequestHandler } from "express";
import multer from "multer";
import { findMissingDriverDocs } from "./haitiDriverDocs";
import { countryPolicy, storeModuleEvidence } from "./identityRetention";
import { identityLimit, reviewer, stepUp } from "./identityReviewAccess";
import { getSignedStreamUrl, privateIdentityStorage } from "./wasabi";

const path = "/api/delivery/application/document?key=";
const pattern = /^driver-docs\/([1-9]\d*)\/[a-f0-9-]+\.jpg$/;
export const driverDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 1, fieldSize: 128 },
});

export const requireDriverConsent: RequestHandler = (req, res, next) => {
  const country = req.user?.country ?? "";
  const policy = countryPolicy(country);
  if (
    !policy ||
    !privateIdentityStorage() ||
    !process.env.IDV_MANUAL_COUNTRIES?.split("|").includes(country) ||
    req.get("x-evidence-consent") !== policy.version
  ) {
    res.status(403).json({ error: "Private evidence consent required" });
    return;
  }
  res.set("Cache-Control", "private, no-store");
  next();
};

export async function uploadDriverDocument(
  userId: number,
  buffer: Buffer,
  mimetype: string,
  version: string,
) {
  const key = await storeModuleEvidence(
    userId,
    `driver-docs/${userId}`,
    buffer,
    mimetype,
    version,
  );
  return { key, url: path + encodeURIComponent(key) };
}

function ownedKey(userId: number, url: unknown) {
  if (typeof url !== "string" || !url.startsWith(path)) return null;
  try {
    const key = decodeURIComponent(url.slice(path.length));
    return Number(pattern.exec(key)?.[1]) === userId &&
      url === path + encodeURIComponent(key)
      ? key
      : null;
  } catch {
    return null;
  }
}
export async function documentBelongsToApplicant(userId: number, url: unknown) {
  const key = ownedKey(userId, url);
  if (!key) return false;
  const result = await db.execute(
    sql`SELECT 1 FROM identity_evidence WHERE subject=${userId} AND object_key=${key} AND delete_after>now()`,
  );
  return result.rows.length === 1;
}

export const validateDriverEvidence: RequestHandler = async (
  req,
  res,
  next,
) => {
  const keys: string[] = [];
  for (const [field, value] of Object.entries(req.body ?? {})) {
    if (!value || !/^(photo|facePhoto|selfiePhoto)/.test(field)) continue;
    const key = ownedKey(Number(req.userId), value);
    if (!key) {
      res.status(400).json({ code: "INVALID_DRIVER_EVIDENCE" });
      return;
    }
    keys.push(key);
  }
  if (keys.length) {
    const rows = await db.execute(
      sql`SELECT object_key FROM identity_evidence WHERE subject=${req.userId} AND object_key=ANY(${sql.param(keys)}::text[]) AND delete_after>now()`,
    );
    const required = [
      req.body.photoNationalId,
      req.body.facePhotoHoldingId,
      req.body.photoLicenseFront,
      req.body.photoVehicleRegistration,
    ].filter(Boolean);
    if (
      rows.rows.length !== new Set(keys).size ||
      new Set(required).size !== required.length
    ) {
      res.status(409).json({ code: "INVALID_DRIVER_EVIDENCE" });
      return;
    }
  }
  next();
};

const ownerOrReview =
  (middleware: RequestHandler): RequestHandler =>
  (req, res, next) => {
    const key = req.query.key;
    if (typeof key !== "string" || !pattern.test(key)) {
      res.sendStatus(400);
      return;
    }
    if (Number(pattern.exec(key)?.[1]) === req.userId) {
      next();
      return;
    }
    return middleware(req, res, next);
  };
export const driverReview = [
  identityLimit,
  ownerOrReview(reviewer),
  ownerOrReview(stepUp),
];
export const serveDriverDocument: RequestHandler = async (req, res) => {
  const key = String(req.query.key);
  const owner = Number(pattern.exec(key)?.[1]);
  if (!owner || !privateIdentityStorage()) {
    res.sendStatus(403);
    return;
  }
  const audit =
    await db.execute(sql`INSERT INTO identity_history(subject,actor,event)
 SELECT subject,${req.userId},'module_document_access' FROM identity_evidence
 WHERE subject=${owner} AND object_key=${key} AND delete_after>now() RETURNING id`);
  if (!audit.rows.length) {
    res.sendStatus(403);
    return;
  }
  res.set({
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
  });
  const url = await getSignedStreamUrl(key, 90);
  res.status(302).set("Location", url).end();
};

// Batch a single application review under one fresh step-up, never the whole queue.
export const driverDecision = [identityLimit, reviewer, stepUp];
export const driverEvidence: RequestHandler = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || !privateIdentityStorage()) {
    res.sendStatus(403);
    return;
  }
  const docs = await db.transaction(async (tx) => {
    const [app] = await tx
      .select()
      .from(driverApplicationsTable)
      .where(eq(driverApplicationsTable.id, id))
      .for("share");
    if (
      !app ||
      app.userId === req.userId ||
      app.status !== "pending" ||
      !countryPolicy(app.country)
    )
      return null;
    const eligible = await tx.execute(
      sql`SELECT 1 FROM users WHERE id=${app.userId} AND country=${app.country} AND NOT is_banned`,
    );
    if (!eligible.rows.length) return null;
    const fields = Object.entries(app).filter(
      ([field, value]) => value && /^(photo|facePhoto|selfiePhoto)/.test(field),
    );
    const links: Record<string, string> = {};
    for (const [field, value] of fields) {
      const key = ownedKey(app.userId, value);
      if (!key) return null;
      const retained = await tx.execute(
        sql`SELECT 1 FROM identity_evidence WHERE subject=${app.userId} AND object_key=${key} AND delete_after>now() FOR SHARE`,
      );
      if (!retained.rows.length) return null;
      links[field] = await getSignedStreamUrl(key, 90);
    }
    if (
      findMissingDriverDocs(app, app.vehicleType ?? "").length ||
      !links.photoNationalId ||
      !links.facePhotoHoldingId
    )
      return null;
    await tx.execute(
      sql`INSERT INTO identity_history(subject,actor,event) VALUES(${app.userId},${req.userId},${"driver_preview_" + id})`,
    );
    return links;
  });
  if (!docs) {
    res.sendStatus(409);
    return;
  }
  res.set("Referrer-Policy", "no-referrer").json(docs);
};

export const driverAction: RequestHandler = async (req, res, next) => {
  const id = Number(req.params.id);
  const action = String(req.route.path).split("/").pop();
  if (!Number.isSafeInteger(id) || id < 1) {
    res.sendStatus(400);
    return;
  }
  const {
    rows: [app],
  } = await db.execute(
    sql`SELECT user_id,status,updated_at,vehicle_type FROM driver_applications WHERE id=${id}`,
  );
  if (!app || app.user_id === req.userId) {
    res.sendStatus(403);
    return;
  }
  if (action === "approve") {
    if (req.body?.vehicleType && req.body.vehicleType !== app.vehicle_type) {
      res.sendStatus(409);
      return;
    }
    const access =
      await db.execute(sql`SELECT 1 FROM identity_history h JOIN driver_applications a ON a.user_id=h.subject
 WHERE a.id=${id} AND a.status='pending' AND h.actor=${req.userId}
 AND h.event=${"driver_preview_" + id} AND h.occurred_at>=a.updated_at AND h.occurred_at>now()-interval '15 minutes'`);
    if (!access.rows.length) {
      res.sendStatus(409);
      return;
    }
  }
  if (
    (action === "reactivate" || action === "unsuspend") &&
    app.status !== "suspended"
  ) {
    res.sendStatus(409);
    return;
  }
  await db.execute(
    sql`INSERT INTO identity_history(subject,actor,event) VALUES(${app.user_id},${req.userId},${"driver_request_" + action})`,
  );
  next();
};

// Re-evaluate the audited application and retained references in the approval
// UPDATE itself so withdrawal or a subsequent submission invalidates review.
export function driverApprovalGuard(id: number, actor: number) {
  return sql`EXISTS (
 SELECT 1 FROM users u JOIN identity_history h ON h.subject=u.id
 WHERE u.id=driver_applications.user_id AND u.country=driver_applications.country
 AND NOT u.is_banned AND h.actor=${actor} AND h.event=${"driver_preview_" + id}
 AND h.occurred_at>=driver_applications.updated_at AND h.occurred_at>now()-interval '15 minutes'
 ) AND NOT EXISTS (
 SELECT 1 FROM unnest(ARRAY[driver_applications.photo_national_id,driver_applications.face_photo_holding_id,
 driver_applications.photo_vehicle_registration,driver_applications.photo_license_front]) AS doc(reference)
 WHERE doc.reference IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM identity_evidence e WHERE e.subject=driver_applications.user_id AND e.delete_after>now()
 AND doc.reference=${path} || replace(e.object_key,'/','%2F')
 ))`;
}
