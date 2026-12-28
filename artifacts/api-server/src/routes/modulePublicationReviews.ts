import { catalogCountries, mayManageCatalog, selectedCatalogCountries } from "../lib/catalogScope";
import { moderateDigitalListing } from "../lib/digitalCatalogModeration";
/**
 * Admin APIs for 5-minute module publication review queues + catalog model
 * reject/delete (admin + super admin).
 */
import { Router } from "express";
import { requireAdmin, requireModerator, requireSuperAdmin } from "../middlewares/auth";
import {
  getModuleReviewCounters,
  getModuleUnderReviewBadges,
  listModuleCatalogItems,
  listModuleUnderReview,
  sweepModulePublicationReviews,
} from "../lib/modulePublicationReviewSweep";
import {
  normalizeModulePublicationKey,
  type ModulePublicationKey,
} from "../lib/modulePublicationReview";
import { rejectModulePublicationEntity } from "../lib/rejectModulePublicationEntity";
import {
  catalogItemTablesForModule,
  deleteModulePublicationEntity,
  isModuleCatalogItemTable,
  listCatalogItemIdsForBulk,
} from "../lib/deleteModulePublicationEntity";

const router = Router();

router.get("/admin/module-reviews/badges", requireModerator, async (req, res) => {
  const badges = await getModuleUnderReviewBadges(catalogCountries(req.user!));
  res.json({ badges });
});

router.get("/admin/module-reviews/counters", requireModerator, async (req, res): Promise<void> => {
  const moduleKey = normalizeModulePublicationKey(req.query.module);
  const country = typeof req.query.country === "string" ? req.query.country.trim() : null;
  const from = typeof req.query.from === "string" ? req.query.from : null;
  const to = typeof req.query.to === "string" ? req.query.to : null;

  const counters = await getModuleReviewCounters({
    countries: catalogCountries(req.user!),
    module: moduleKey,
    country: country || null,
    from,
    to,
  });
  res.json({ counters });
});

router.get("/admin/module-reviews/:module/items", requireAdmin, async (req, res): Promise<void> => {
  const module = normalizeModulePublicationKey(req.params.module);
  if (!module) {
    res.status(400).json({ error: "Invalid module" });
    return;
  }
  const reviewStatus = typeof req.query.reviewStatus === "string" ? req.query.reviewStatus : "";
  const limit = Math.min(300, Math.max(1, Math.floor(Number(req.query.limit) || 200)));
  const catalog = req.query.catalog === "local" || req.query.catalog === "digital" ? req.query.catalog : undefined;
  const items = await listModuleCatalogItems(module as ModulePublicationKey, { reviewStatus, limit, countries: selectedCatalogCountries(req.user!, req.query.country), catalog });
  res.json({ module, items });
});

router.post("/admin/module-reviews/:module/items/reject-all", requireSuperAdmin, async (req, res): Promise<void> => {
  const module = normalizeModulePublicationKey(req.params.module);
  if (!module) {
    res.status(400).json({ error: "Invalid module" });
    return;
  }
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 2000) : "";
  if (!reason || req.body?.scope !== "under_review") {
    res.status(400).json({ error: "Reason and explicit under_review scope required" });
    return;
  }
  const reviewStatuses = ["under_review"];
  const tables = catalogItemTablesForModule(module);
  let rejected = 0;
  let attempted = 0;
  const errors: Array<{ entityTable: string; id: number; error: string }> = [];
  for (const entityTable of tables) {
    const ids = await listCatalogItemIdsForBulk({ entityTable, reviewStatuses, limit: 500 });
    for (const entityId of ids) {
      attempted += 1;
      const result = await rejectModulePublicationEntity({
        entityTable,
        entityId,
        reason,
        rejectedBy: req.userId!,
      });
      if (result.ok) rejected += 1;
      else errors.push({ entityTable, id: entityId, error: result.error });
    }
  }
  res.json({ ok: true, module, rejected, attempted, errors });
});

router.post("/admin/module-reviews/:module/items/delete-all", requireSuperAdmin, async (req, res): Promise<void> => {
  const module = normalizeModulePublicationKey(req.params.module);
  if (!module) {
    res.status(400).json({ error: "Invalid module" });
    return;
  }
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 2000) : "";
  if (!reason || req.body?.scope !== "rejected") {
    res.status(400).json({ error: "Reason and explicit rejected scope required" });
    return;
  }
  const reviewStatuses = ["rejected"];
  const tables = catalogItemTablesForModule(module);
  let deleted = 0;
  let attempted = 0;
  const errors: Array<{ entityTable: string; id: number; error: string }> = [];
  for (const entityTable of tables) {
    const ids = await listCatalogItemIdsForBulk({ entityTable, reviewStatuses, limit: 500 });
    for (const entityId of ids) {
      attempted += 1;
      const result = await deleteModulePublicationEntity({
        entityTable,
        entityId,
        reason,
        deletedBy: req.userId!,
      });
      if (result.ok) deleted += 1;
      else errors.push({ entityTable, id: entityId, error: result.error });
    }
  }
  res.json({ ok: true, module, deleted, attempted, errors });
});

router.get("/admin/module-reviews/:module", requireModerator, async (req, res): Promise<void> => {
  const module = normalizeModulePublicationKey(req.params.module);
  if (!module) {
    res.status(400).json({ error: "Invalid module" });
    return;
  }
  const limit = Math.min(200, Math.max(1, Math.floor(Number(req.query.limit) || 100)));
  const items = await listModuleUnderReview(module as ModulePublicationKey, limit, selectedCatalogCountries(req.user!, req.query.country));
  res.json({ module, items });
});

router.post(
  "/admin/module-reviews/:module/:entityTable/:entityId/reject",
  requireAdmin,
  async (req, res): Promise<void> => {
    const module = normalizeModulePublicationKey(req.params.module);
    if (!module) {
      res.status(400).json({ error: "Invalid module" });
      return;
    }
    const entityTable = String(req.params.entityTable || "").trim().toLowerCase();
    const entityId = Number(req.params.entityId);
    if (!await mayManageCatalog(req.user!, module, entityTable, entityId, req.body?.country)) {
      res.status(403).json({ error: "Outside authorized catalog" });
      return;
    }
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason) {
      res.status(400).json({ error: "reason is required" });
      return;
    }

    const result = entityTable === "digital_service_listings"
      ? await moderateDigitalListing({ id: entityId, actor: req.userId!, decision: "reject", reason, countries: selectedCatalogCountries(req.user!, req.body?.country) })
      : await rejectModulePublicationEntity({ entityTable, entityId, reason, rejectedBy: req.userId! });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, module, entityTable, entityId });
  },
);

router.post(
  "/admin/module-reviews/:module/:entityTable/:entityId/delete",
  requireAdmin,
  async (req, res): Promise<void> => {
    const module = normalizeModulePublicationKey(req.params.module);
    if (!module) {
      res.status(400).json({ error: "Invalid module" });
      return;
    }
    const entityTable = String(req.params.entityTable || "").trim().toLowerCase();
    if (!isModuleCatalogItemTable(entityTable)) {
      res.status(400).json({ error: "Only catalog items can be deleted here" });
      return;
    }
    const entityId = Number(req.params.entityId);
    if (!await mayManageCatalog(req.user!, module, entityTable, entityId, req.body?.country)) {
      res.status(403).json({ error: "Outside authorized catalog" });
      return;
    }
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim()
        : "Deleted by admin";

    const result = entityTable === "digital_service_listings"
      ? await moderateDigitalListing({ id: entityId, actor: req.userId!, decision: "delete", reason, countries: selectedCatalogCountries(req.user!, req.body?.country) })
      : await deleteModulePublicationEntity({ entityTable, entityId, reason, deletedBy: req.userId! });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, module, entityTable, entityId });
  },
);

router.post("/admin/module-reviews/services/digital_service_listings/:entityId/approve", requireAdmin, async (req, res): Promise<void> => {
  const entityId = Number(req.params.entityId);
  if (!await mayManageCatalog(req.user!, "services", "digital_service_listings", entityId, req.body?.country)) {
    res.status(403).json({ error: "Outside authorized catalog" }); return;
  }
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const result = await moderateDigitalListing({ id: entityId, actor: req.userId!, decision: "approve", reason, countries: selectedCatalogCountries(req.user!, req.body?.country) });
  if (!result.ok) { res.status(result.status).json({ error: result.error }); return; }
  res.json({ ok: true, module: "services", entityTable: "digital_service_listings", entityId });
});

router.post("/admin/module-reviews/sweep", requireSuperAdmin, async (_req, res) => {
  const result = await sweepModulePublicationReviews();
  res.json(result);
});

export default router;
