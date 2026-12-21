import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { getRole } from "../middlewares/auth";
import { requireAdminMfaIfEnrolled } from "./adminMfa";
import { userHasVerifiedIdentity } from "./userIdentityEligibility";
export const identityLimit = rateLimit({
  windowMs: 600000,
  limit: 10,
  keyGenerator: (req) => String(req.userId),
});
export const reviewer: RequestHandler = async (req, res, next) => {
  const {
    rows: [admin],
  } = await db.execute(
    sql`SELECT role,is_super_admin AS "isSuperAdmin",admin_scope_country,admin_scope_countries,admin_scope_department,admin_scope_city FROM users WHERE id=${req.userId} AND NOT is_banned AND NOT is_admin_suspended`,
  );
  if (
    !admin ||
    !["superadmin", "admin", "user"].includes(String(admin.role)) ||
    (getRole(admin) !== "superadmin" &&
      (admin.role !== "admin" ||
        !process.env.IDV_REVIEWER_IDS?.split(",").includes(
          String(req.userId),
        ) ||
        admin.admin_scope_country ||
        admin.admin_scope_countries ||
        admin.admin_scope_department ||
        admin.admin_scope_city))
  ) {
    res.sendStatus(403);
    return;
  }
  res.set("Cache-Control", "private, no-store");
  next();
};
export const stepUp: RequestHandler = async (req, res, next) => {
  if (!["superadmin", "admin", "user"].includes(req.user?.role ?? "")) {
    res.sendStatus(403);
    return;
  }
  if (
    await requireAdminMfaIfEnrolled(
      Number(req.userId),
      req.get("x-admin-mfa-code"),
      {
        failClosed: true,
        requireEnrolled: true,
      },
    )
  ) {
    res.status(403).json({ error: "Administrator MFA required" });
    return;
  }
  res.set("Cache-Control", "private, no-store");
  next();
};

// Previous module-specific evidence requires an inventory and approved migration.
// Never authorize an identity approval from those older decision endpoints by default.
const legacyReview: RequestHandler = (req, res, next) => {
  if (
    req.method !== "GET" &&
    process.env.IDV_LEGACY_REVIEW_ENABLED !== "true"
  ) {
    res.status(409).json({
      error: "Legacy review is unavailable",
      code: "IDENTITY_REVIEW_REQUIRED",
    });
    return;
  }
  next();
};
export const moduleReview = [reviewer, identityLimit, legacyReview, stepUp];
export const moduleDocument: RequestHandler = async (req, res, next) => {
  const key = req.query.key;
  if (
    typeof key !== "string" ||
    !/^(beauty|services|seller|restaurant)-idv\/[1-9]\d*\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(
      key,
    )
  ) {
    res.sendStatus(400);
    return;
  }
  const owner = Number(key.split("/")[1]);
  if (!Number.isSafeInteger(owner) || owner === req.userId) {
    res.sendStatus(403);
    return;
  }
  const access = await db.execute(
    sql`INSERT INTO identity_history(subject,actor,event) SELECT subject,${req.userId},'module_document_access' FROM identity_evidence WHERE subject=${owner} AND object_key=${key} AND delete_after>now() RETURNING id`,
  );
  if (!access.rows.length) {
    res.sendStatus(403);
    return;
  }
  res.set("Referrer-Policy", "no-referrer");
  next();
};

// Do not accept evidence into a queue with no authorized decision workflow.
export const requireCentralCapture: RequestHandler = async (req, res, next) => {
  if (
    process.env.IDV_LEGACY_REVIEW_ENABLED === "true" ||
    (await userHasVerifiedIdentity(Number(req.userId))).ok
  ) {
    next();
    return;
  }
  res.status(409).json({
    code: "IDENTITY_REVIEW_REQUIRED",
    verificationPath: "/kyc",
    error: "Continue in shared identity verification",
  });
};
