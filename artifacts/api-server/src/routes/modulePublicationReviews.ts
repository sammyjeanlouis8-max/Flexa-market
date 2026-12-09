/**
 * Admin APIs for 16-minute module publication review queues.
 */
import { Router } from "express";
import { requireModerator } from "../middlewares/auth";
import {
  getModuleReviewCounters,
  getModuleUnderReviewBadges,
  listModuleUnderReview,
  sweepModulePublicationReviews,
} from "../lib/modulePublicationReviewSweep";
import {
  normalizeModulePublicationKey,
  type ModulePublicationKey,
} from "../lib/modulePublicationReview";
import { rejectModulePublicationEntity } from "../lib/rejectModulePublicationEntity";

const router = Router();

router.get("/admin/module-reviews/badges", requireModerator, async (_req, res) => {
  const badges = await getModuleUnderReviewBadges();
  res.json({ badges });
});

router.get("/admin/module-reviews/counters", requireModerator, async (req, res): Promise<void> => {
  const moduleKey = normalizeModulePublicationKey(req.query.module);
  const country = typeof req.query.country === "string" ? req.query.country.trim() : null;
  const from = typeof req.query.from === "string" ? req.query.from : null;
  const to = typeof req.query.to === "string" ? req.query.to : null;

  const counters = await getModuleReviewCounters({
    module: moduleKey,
    country: country || null,
    from,
    to,
  });
  res.json({ counters });
});

router.get("/admin/module-reviews/:module", requireModerator, async (req, res): Promise<void> => {
  const module = normalizeModulePublicationKey(req.params.module);
  if (!module) {
    res.status(400).json({ error: "Invalid module" });
    return;
  }
  const limit = Math.min(200, Math.max(1, Math.floor(Number(req.query.limit) || 100)));
  const items = await listModuleUnderReview(module as ModulePublicationKey, limit);
  res.json({ module, items });
});

router.post(
  "/admin/module-reviews/:module/:entityTable/:entityId/reject",
  requireModerator,
  async (req, res): Promise<void> => {
    const module = normalizeModulePublicationKey(req.params.module);
    if (!module) {
      res.status(400).json({ error: "Invalid module" });
      return;
    }
    const entityTable = String(req.params.entityTable || "").trim().toLowerCase();
    const entityId = Number(req.params.entityId);
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason) {
      res.status(400).json({ error: "reason is required" });
      return;
    }

    const result = await rejectModulePublicationEntity({
      entityTable,
      entityId,
      reason,
      rejectedBy: req.userId!,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, module, entityTable, entityId });
  },
);

router.post("/admin/module-reviews/sweep", requireModerator, async (_req, res) => {
  const result = await sweepModulePublicationReviews();
  res.json(result);
});

export default router;