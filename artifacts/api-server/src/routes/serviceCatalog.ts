import { Router } from "express";
import { db, servicesAuditLogsTable } from "@workspace/db";
import { sql } from "drizzle-orm";
import { requireAdmin, getRole } from "../middlewares/auth";
import { catalogCountries, catalogFilter } from "../lib/catalogScope";

const router = Router();
function source(kind: string) {
  return kind === "local"
    ? "services_offerings"
    : kind === "digital"
      ? "digital_service_listings"
      : null;
}
router.get(
  "/services/admin/catalog/:kind",
  requireAdmin,
  async (req, res): Promise<void> => {
    const entity = source(String(req.params.kind));
    if (!entity) {
      res.sendStatus(404);
      return;
    }
    const offset = Math.max(
      0,
      Number.parseInt(String(req.query.offset), 10) || 0,
    );
    const scope =
      catalogFilter(entity, catalogCountries(req.user!)) ?? sql`true`;
    const fields =
      entity === "services_offerings"
        ? sql`name AS title,image_url AS cover,category_slug AS category,review_status AS review`
        : sql`title,cover_image AS cover,category,status AS review`;
    const rows =
      await db.execute(sql`SELECT id,description,status,gallery,${fields},
 (SELECT json_agg(h ORDER BY h.created_at DESC) FROM
 (SELECT action,actor_id,created_at,meta FROM services_audit_logs
 WHERE entity_type=${entity} AND entity_id=${sql.identifier(entity)}.id ORDER BY created_at DESC LIMIT 25) h) AS history
 FROM ${sql.identifier(entity)} WHERE ${scope} ORDER BY id DESC LIMIT 25 OFFSET ${offset}`);
    res.json(rows.rows);
  },
);
router.patch(
  "/services/admin/catalog/:kind/:id",
  requireAdmin,
  async (req, res): Promise<void> => {
    const entity = source(String(req.params.kind)),
      id = Number(req.params.id);
    if (!entity || !Number.isSafeInteger(id) || id < 1) {
      res.sendStatus(404);
      return;
    }
    const action = String(req.body?.action),
      reason = String(req.body?.reason || "")
        .trim()
        .slice(0, 1000);
    const local = entity === "services_offerings";
    const title = String(req.body?.title || "")
      .trim()
      .slice(0, 160);
    const description = String(req.body?.description || "")
      .trim()
      .slice(0, 4000);
    if (action === "edit" && getRole(req.user) !== "superadmin") {
      res.sendStatus(403);
      return;
    }
    if (
      (["reject", "delete"].includes(action) && !reason) ||
      (action === "edit" && title.length < 3)
    ) {
      res.sendStatus(400);
      return;
    }
    const scope =
      catalogFilter(entity, catalogCountries(req.user!)) ?? sql`true`;
    const changes = {
      edit: sql`${sql.identifier(local ? "name" : "title")}=${title},description=${description}`,
      approve: local
        ? sql`review_status='approved',rejection_reason=NULL,rejected_at=NULL,rejected_by=NULL,auto_approve_at=NULL`
        : sql`status='published'`,
      reject: local
        ? sql`review_status='rejected',rejection_reason=${reason},rejected_by=${req.userId!},rejected_at=NOW(),auto_approve_at=NULL`
        : sql`status='rejected'`,
      close: local ? sql`status='inactive'` : sql`status='paused'`,
      reopen: local ? sql`status='active'` : sql`status='published'`,
      delete: local
        ? sql`status='archived',auto_approve_at=NULL`
        : sql`status='deleted'`,
    };
    if (!Object.hasOwn(changes, action)) {
      res.sendStatus(400);
      return;
    }
    const updated = await db.transaction(async (tx) => {
      const result = await tx.execute(sql`UPDATE ${sql.identifier(entity)}
 SET ${changes[action as keyof typeof changes]}, updated_at=NOW()
 WHERE id=${id} AND ${scope} AND status NOT IN ('deleted','archived','draft')
 ${action === "reopen" ? (local ? sql`AND status='inactive' AND review_status='approved' AND image_url IS NOT NULL` : sql`AND status='paused' AND cover_image IS NOT NULL`) : sql``}
 ${action === "close" ? (local ? sql`AND status='active'` : sql`AND status='published'`) : sql``}
 ${action === "approve" && !local ? sql`AND status IN ('rejected','under_review') AND cover_image IS NOT NULL` : sql``}
 RETURNING id`);
      if (!result.rows.length) return false;
      await tx
        .insert(servicesAuditLogsTable)
        .values({
          actorId: req.userId,
          action: "admin." + action,
          entityType: entity,
          entityId: id,
          meta: { reason },
        });
      return true;
    });
    if (!updated) {
      res.sendStatus(404);
      return;
    }
    res.json({ ok: true });
  },
);
export default router;
