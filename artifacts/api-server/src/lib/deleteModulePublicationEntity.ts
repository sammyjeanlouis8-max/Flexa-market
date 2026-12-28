/**
 * Soft-delete (or archive/unpublish) one module catalog item so it leaves
 * public and owner active lists. Complements rejectModulePublicationEntity.
 */
import { and, eq, inArray, ne } from "drizzle-orm";
import {
  db,
  beautyServicesTable,
  servicesOfferingsTable,
  restaurantDishModelsTable,
  restaurantDailyMenuItemsTable,
  autopartsListingsTable,
  wholesaleProductsTable,
} from "@workspace/db";

const ITEM_TABLES = new Set([
  "beauty_services",
  "services_offerings",
  "digital_service_listings",
  "restaurant_dish_models",
  "restaurant_daily_menu_items",
  "autoparts_listings",
  "wholesale_products",
]);

export function isModuleCatalogItemTable(entityTable: string): boolean {
  return ITEM_TABLES.has(String(entityTable || "").trim().toLowerCase());
}

/** Entity tables that are catalog "models" for a module key. */
export function catalogItemTablesForModule(module: string): string[] {
  switch (module) {
    case "beauty":
      return ["beauty_services"];
    case "services":
      return ["services_offerings"];
    case "restaurant":
      return ["restaurant_dish_models", "restaurant_daily_menu_items"];
    case "autoparts":
      return ["autoparts_listings"];
    case "wholesale":
      return ["wholesale_products"];
    default:
      return [];
  }
}

export async function deleteModulePublicationEntity(input: {
  entityTable: string;
  entityId: number;
  reason: string;
  deletedBy: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const entityTable = String(input.entityTable || "").trim().toLowerCase();
  const entityId = Number(input.entityId);
  if (!ITEM_TABLES.has(entityTable) || !Number.isFinite(entityId) || entityId <= 0) {
    return { ok: false, status: 400, error: "Invalid entity" };
  }

  const reason = String(input.reason || "Deleted by admin").trim().slice(0, 2000);
  const now = new Date();

  async function done(rows: Array<{ id: number }>) {
    if (!rows.length) {
      return { ok: false as const, status: 404, error: "Not found or already deleted" };
    }
    return { ok: true as const };
  }

  if (entityTable === "beauty_services") {
    const rows = await db
      .update(beautyServicesTable)
      .set({
        status: "deleted",
        rejectionReason: reason,
        rejectedAt: now,
        rejectedBy: input.deletedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(beautyServicesTable.id, entityId),
        ne(beautyServicesTable.status, "deleted"),
      ))
      .returning({ id: beautyServicesTable.id });
    return done(rows);
  }

  if (entityTable === "services_offerings") {
    const rows = await db
      .update(servicesOfferingsTable)
      .set({
        status: "archived",
        rejectionReason: reason,
        rejectedAt: now,
        rejectedBy: input.deletedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(servicesOfferingsTable.id, entityId),
        ne(servicesOfferingsTable.status, "archived"),
      ))
      .returning({ id: servicesOfferingsTable.id });
    return done(rows);
  }

  if (entityTable === "restaurant_dish_models") {
    const rows = await db
      .update(restaurantDishModelsTable)
      .set({
        isDeleted: true,
        rejectionReason: reason,
        rejectedAt: now,
        rejectedBy: input.deletedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(restaurantDishModelsTable.id, entityId),
        eq(restaurantDishModelsTable.isDeleted, false),
      ))
      .returning({ id: restaurantDishModelsTable.id });
    return done(rows);
  }

  if (entityTable === "restaurant_daily_menu_items") {
    // No soft-delete column — remove the row after stamping rejection metadata.
    await db
      .update(restaurantDailyMenuItemsTable)
      .set({
        rejectionReason: reason,
        rejectedAt: now,
        rejectedBy: input.deletedBy,
        autoApproveAt: null,
        reviewStatus: "rejected",
        updatedAt: now,
      } as any)
      .where(eq(restaurantDailyMenuItemsTable.id, entityId));
    const rows = await db
      .delete(restaurantDailyMenuItemsTable)
      .where(eq(restaurantDailyMenuItemsTable.id, entityId))
      .returning({ id: restaurantDailyMenuItemsTable.id });
    return done(rows);
  }

  if (entityTable === "autoparts_listings") {
    const rows = await db
      .update(autopartsListingsTable)
      .set({
        status: "unpublished",
        rejectionReason: reason,
        rejectedAt: now,
        rejectedBy: input.deletedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(autopartsListingsTable.id, entityId),
        ne(autopartsListingsTable.status, "unpublished"),
      ))
      .returning({ id: autopartsListingsTable.id });
    return done(rows);
  }

  if (entityTable === "wholesale_products") {
    const rows = await db
      .update(wholesaleProductsTable)
      .set({
        status: "archived",
        rejectionReason: reason,
        rejectedAt: now,
        rejectedBy: input.deletedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(wholesaleProductsTable.id, entityId),
        ne(wholesaleProductsTable.status, "archived"),
      ))
      .returning({ id: wholesaleProductsTable.id });
    return done(rows);
  }

  return { ok: false, status: 400, error: "Unsupported entity table" };
}

/** Select non-deleted catalog item ids for bulk ops. */
export async function listCatalogItemIdsForBulk(input: {
  entityTable: string;
  reviewStatuses?: string[];
  limit?: number;
}): Promise<number[]> {
  const entityTable = String(input.entityTable || "").trim().toLowerCase();
  const limit = Math.min(500, Math.max(1, input.limit ?? 500));
  const statuses = (input.reviewStatuses?.length
    ? input.reviewStatuses
    : ["under_review", "approved", "rejected"]) as string[];

  if (entityTable === "beauty_services") {
    const rows = await db
      .select({ id: beautyServicesTable.id })
      .from(beautyServicesTable)
      .where(and(
        inArray(beautyServicesTable.reviewStatus, statuses as any),
        ne(beautyServicesTable.status, "deleted"),
      ))
      .limit(limit);
    return rows.map((r) => r.id);
  }
  if (entityTable === "services_offerings") {
    const rows = await db
      .select({ id: servicesOfferingsTable.id })
      .from(servicesOfferingsTable)
      .where(and(
        inArray(servicesOfferingsTable.reviewStatus, statuses as any),
        ne(servicesOfferingsTable.status, "archived"),
      ))
      .limit(limit);
    return rows.map((r) => r.id);
  }
  if (entityTable === "restaurant_dish_models") {
    const rows = await db
      .select({ id: restaurantDishModelsTable.id })
      .from(restaurantDishModelsTable)
      .where(and(
        inArray(restaurantDishModelsTable.reviewStatus, statuses as any),
        eq(restaurantDishModelsTable.isDeleted, false),
      ))
      .limit(limit);
    return rows.map((r) => r.id);
  }
  if (entityTable === "restaurant_daily_menu_items") {
    const rows = await db
      .select({ id: restaurantDailyMenuItemsTable.id })
      .from(restaurantDailyMenuItemsTable)
      .where(inArray(restaurantDailyMenuItemsTable.reviewStatus, statuses as any))
      .limit(limit);
    return rows.map((r) => r.id);
  }
  if (entityTable === "autoparts_listings") {
    const rows = await db
      .select({ id: autopartsListingsTable.id })
      .from(autopartsListingsTable)
      .where(and(
        inArray(autopartsListingsTable.reviewStatus, statuses as any),
        ne(autopartsListingsTable.status, "unpublished"),
      ))
      .limit(limit);
    return rows.map((r) => r.id);
  }
  if (entityTable === "wholesale_products") {
    const rows = await db
      .select({ id: wholesaleProductsTable.id })
      .from(wholesaleProductsTable)
      .where(and(
        inArray(wholesaleProductsTable.reviewStatus, statuses as any),
        ne(wholesaleProductsTable.status, "archived"),
      ))
      .limit(limit);
    return rows.map((r) => r.id);
  }
  return [];
}
