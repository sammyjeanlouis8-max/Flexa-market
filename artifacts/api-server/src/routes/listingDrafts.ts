import { Router } from "express";
import { db, listingDraftsTable } from "@workspace/db";
import { and, desc, eq } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { logger } from "../lib/logger";
import {
  evaluateListingDraftVersionSync,
  isValidClientDraftId,
  normalizePublishIdempotencyKey,
  sanitizeListingDraftPayload,
} from "../lib/listingDraftSync";

const router = Router();

type DraftRow = typeof listingDraftsTable.$inferSelect;

function serializeDraft(row: DraftRow) {
  return {
    clientDraftId: row.clientDraftId,
    country: row.country,
    payload: row.payload,
    version: row.version,
    publishIdempotencyKey: row.publishIdempotencyKey ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function parseClientDraftIdParam(raw: string | undefined): string | null {
  const id = String(raw ?? "").trim();
  if (!isValidClientDraftId(id)) return null;
  return id;
}

/**
 * GET /api/listings/drafts
 */
router.get("/listings/drafts", requireAuth, async (req: any, res) => {
  try {
    const ownerId = req.userId as number;
    const rows = await db
      .select()
      .from(listingDraftsTable)
      .where(eq(listingDraftsTable.ownerId, ownerId))
      .orderBy(desc(listingDraftsTable.updatedAt));
    res.json({ drafts: rows.map(serializeDraft) });
  } catch (err) {
    logger.error({ err }, "GET /listings/drafts failed");
    res.status(500).json({ error: "Failed to load drafts" });
  }
});

/**
 * GET /api/listings/drafts/:clientDraftId
 */
router.get("/listings/drafts/:clientDraftId", requireAuth, async (req: any, res) => {
  try {
    const clientDraftId = parseClientDraftIdParam(req.params.clientDraftId);
    if (!clientDraftId) {
      res.status(400).json({ error: "Invalid draft id" });
      return;
    }
    const ownerId = req.userId as number;
    const [row] = await db
      .select()
      .from(listingDraftsTable)
      .where(and(
        eq(listingDraftsTable.ownerId, ownerId),
        eq(listingDraftsTable.clientDraftId, clientDraftId),
      ))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: "Draft not found" });
      return;
    }
    res.json({ draft: serializeDraft(row) });
  } catch (err) {
    logger.error({ err }, "GET /listings/drafts/:clientDraftId failed");
    res.status(500).json({ error: "Failed to load draft" });
  }
});

/**
 * PUT /api/listings/drafts/:clientDraftId — upsert with version conflict detection
 */
router.put("/listings/drafts/:clientDraftId", requireAuth, async (req: any, res) => {
  try {
    const clientDraftId = parseClientDraftIdParam(req.params.clientDraftId);
    if (!clientDraftId) {
      res.status(400).json({ error: "Invalid draft id" });
      return;
    }
    const ownerId = req.userId as number;
    const country = String(req.body?.country ?? "").trim();
    if (!country) {
      res.status(400).json({ error: "country is required" });
      return;
    }
    const clientVersion = Number(req.body?.version);
    if (!Number.isFinite(clientVersion)) {
      res.status(400).json({ error: "version is required" });
      return;
    }
    const payload = sanitizeListingDraftPayload(req.body?.payload);
    const publishIdempotencyKey = normalizePublishIdempotencyKey(
      req.body?.publishIdempotencyKey,
    );

    const [existing] = await db
      .select()
      .from(listingDraftsTable)
      .where(and(
        eq(listingDraftsTable.ownerId, ownerId),
        eq(listingDraftsTable.clientDraftId, clientDraftId),
      ))
      .limit(1);

    const decision = evaluateListingDraftVersionSync(
      clientVersion,
      existing?.version ?? null,
    );
    if (decision.action === "conflict") {
      if (existing) {
        res.status(409).json({
          error: "version_conflict",
          draft: serializeDraft(existing),
        });
      } else {
        res.status(409).json({ error: "version_conflict" });
      }
      return;
    }

    const now = new Date();
    if (existing) {
      const [row] = await db
        .update(listingDraftsTable)
        .set({
          country,
          payload,
          version: decision.nextVersion,
          publishIdempotencyKey,
          updatedAt: now,
        })
        .where(and(
          eq(listingDraftsTable.id, existing.id),
          eq(listingDraftsTable.ownerId, ownerId),
        ))
        .returning();
      res.json({ draft: serializeDraft(row) });
      return;
    }

    const [row] = await db
      .insert(listingDraftsTable)
      .values({
        ownerId,
        clientDraftId,
        country,
        payload,
        version: decision.nextVersion,
        publishIdempotencyKey,
        updatedAt: now,
      })
      .returning();
    res.status(201).json({ draft: serializeDraft(row) });
  } catch (err) {
    logger.error({ err }, "PUT /listings/drafts/:clientDraftId failed");
    res.status(500).json({ error: "Failed to save draft" });
  }
});

/**
 * DELETE /api/listings/drafts/:clientDraftId
 */
router.delete("/listings/drafts/:clientDraftId", requireAuth, async (req: any, res) => {
  try {
    const clientDraftId = parseClientDraftIdParam(req.params.clientDraftId);
    if (!clientDraftId) {
      res.status(400).json({ error: "Invalid draft id" });
      return;
    }
    const ownerId = req.userId as number;
    const deleted = await db
      .delete(listingDraftsTable)
      .where(and(
        eq(listingDraftsTable.ownerId, ownerId),
        eq(listingDraftsTable.clientDraftId, clientDraftId),
      ))
      .returning({ id: listingDraftsTable.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: "Draft not found" });
      return;
    }
    res.json({ message: "Deleted" });
  } catch (err) {
    logger.error({ err }, "DELETE /listings/drafts/:clientDraftId failed");
    res.status(500).json({ error: "Failed to delete draft" });
  }
});

export default router;