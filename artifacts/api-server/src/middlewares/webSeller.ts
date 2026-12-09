import type { RequestHandler } from "express";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { access } from "../lib/webPlans";

export const webEnabled = () => process.env.FLEXA_WEB_PLANS === "1";
export const requireSellerModule: RequestHandler = async (req, res, next) => {
  if (!webEnabled()) return next();
  try {
    const uid = (req as any).userId;
    if (!uid) {
      res.sendStatus(401);
      return;
    }
    const [u] = await db
      .select({
        plan: usersTable.subscriptionPlan,
        end: usersTable.subscriptionExpiresAt,
      })
      .from(usersTable)
      .where(eq(usersTable.id, uid));
    if (!u || !access(u.plan, u.end).modules) {
      const lang = String(req.headers["accept-language"] || "en")
        .split(",")[0]
        .slice(0, 2)
        .toLowerCase();
      const messages: Record<string, string> = {
        en: "Business or Professional plan required for this seller module.",
        fr: "Forfait Business ou Professional requis pour ce module vendeur.",
        ht: "Ou bezwen plan Business oswa Professional pou modil vandè sa a.",
        es: "Se requiere el plan Business o Professional para este módulo de vendedor.",
      };
      res.status(403).json({
        error: "SELLER_MODULE_REQUIRED",
        message: messages[lang] || messages.en,
        upgradeRequired: true,
        eligible: ["web_business", "web_professional"],
      });
      return;
    }
    next();
  } catch (e) {
    next(e);
  }
};
