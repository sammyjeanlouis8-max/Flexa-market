import type { RequestHandler } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { moduleRequiredPayload, resolveSellerEntitlement } from "../lib/sellerPlans";
import { hasRole } from "./auth";

/**
 * Restrict seller *write* actions in professional modules.
 * Buyer browse / order / book / message paths must never use this middleware.
 * Legacy paid (standard/premium/vip) and Business/Professional pass.
 */
export const requireSellerModule: RequestHandler = async (req, res, next) => {
  try {
    const uid = (req as any).userId;
    if (!uid) {
      res.sendStatus(401);
      return;
    }
    if (req.user && hasRole(req.user, "admin")) {
      next();
      return;
    }
    const [u] = await db
      .select({
        plan: usersTable.subscriptionPlan,
        end: usersTable.subscriptionExpiresAt,
      })
      .from(usersTable)
      .where(eq(usersTable.id, uid));
    if (!u) {
      res.sendStatus(401);
      return;
    }
    const ent = resolveSellerEntitlement(u.plan, u.end);
    if (!ent.professionalModules) {
      const lang = String(req.headers["accept-language"] || "en")
        .split(",")[0]
        .slice(0, 2)
        .toLowerCase();
      res.status(403).json(moduleRequiredPayload(lang));
      return;
    }
    next();
  } catch (e) {
    next(e);
  }
};
