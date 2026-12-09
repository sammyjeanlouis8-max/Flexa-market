/**
 * Atomically reject one module publication row (business or catalog item).
 * Only rows still under_review/submitted/pending OR already approved/published/verified
 * can flip to rejected — concurrent auto-approve cannot overwrite a reject that landed first,
 * and a reject that races auto-approve only succeeds if the row is still rejectable.
 */
import { and, eq, inArray } from "drizzle-orm";
import {
  db,
  beautyBusinessesTable,
  beautyServicesTable,
  servicesBusinessesTable,
  servicesOfferingsTable,
  restaurantsTable,
  restaurantDishModelsTable,
  restaurantDailyMenuItemsTable,
  autopartsStoresTable,
  autopartsListingsTable,
  wholesaleWarehousesTable,
  wholesaleProductsTable,
} from "@workspace/db";
import { rejectModuleReviewFields } from "./modulePublicationReview";

const ALLOWED_TABLES = new Set([
  "beauty_businesses",
  "beauty_services",
  "services_businesses",
  "services_offerings",
  "restaurants",
  "restaurant_dish_models",
  "restaurant_daily_menu_items",
  "autoparts_stores",
  "autoparts_listings",
  "wholesale_warehouses",
  "wholesale_products",
]);

const BUSINESS_REJECTABLE = ["under_review", "submitted", "approved", "published"] as const;
const ITEM_REJECTABLE = ["under_review", "approved"] as const;
const WAREHOUSE_REJECTABLE = ["pending", "under_review", "verified"] as const;

export async function rejectModulePublicationEntity(input: {
  entityTable: string;
  entityId: number;
  reason: string;
  rejectedBy: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const entityTable = String(input.entityTable || "").trim().toLowerCase();
  const entityId = Number(input.entityId);
  if (!ALLOWED_TABLES.has(entityTable) || !Number.isFinite(entityId) || entityId <= 0) {
    return { ok: false, status: 400, error: "Invalid entity" };
  }

  const rej = rejectModuleReviewFields({
    reason: input.reason,
    rejectedBy: input.rejectedBy,
  });
  const now = new Date();

  async function rejectOrConflict(rows: Array<{ id: number }>) {
    if (!rows.length) {
      return { ok: false as const, status: 409, error: "Not rejectable (missing or already rejected)" };
    }
    return { ok: true as const };
  }

  if (entityTable === "beauty_businesses") {
    const rows = await db
      .update(beautyBusinessesTable)
      .set({
        status: "rejected",
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(beautyBusinessesTable.id, entityId),
        inArray(beautyBusinessesTable.status, [...BUSINESS_REJECTABLE]),
      ))
      .returning({ id: beautyBusinessesTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "beauty_services") {
    const rows = await db
      .update(beautyServicesTable)
      .set({
        reviewStatus: rej.reviewStatus,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(beautyServicesTable.id, entityId),
        inArray(beautyServicesTable.reviewStatus, [...ITEM_REJECTABLE]),
      ))
      .returning({ id: beautyServicesTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "services_businesses") {
    const rows = await db
      .update(servicesBusinessesTable)
      .set({
        status: "rejected",
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(servicesBusinessesTable.id, entityId),
        inArray(servicesBusinessesTable.status, [...BUSINESS_REJECTABLE]),
      ))
      .returning({ id: servicesBusinessesTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "services_offerings") {
    const rows = await db
      .update(servicesOfferingsTable)
      .set({
        reviewStatus: rej.reviewStatus,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(servicesOfferingsTable.id, entityId),
        inArray(servicesOfferingsTable.reviewStatus, [...ITEM_REJECTABLE]),
      ))
      .returning({ id: servicesOfferingsTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "restaurants") {
    const rows = await db
      .update(restaurantsTable)
      .set({
        status: "rejected",
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(restaurantsTable.id, entityId),
        inArray(restaurantsTable.status, [...BUSINESS_REJECTABLE]),
      ))
      .returning({ id: restaurantsTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "restaurant_dish_models") {
    const rows = await db
      .update(restaurantDishModelsTable)
      .set({
        reviewStatus: rej.reviewStatus,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(restaurantDishModelsTable.id, entityId),
        inArray(restaurantDishModelsTable.reviewStatus, [...ITEM_REJECTABLE]),
      ))
      .returning({ id: restaurantDishModelsTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "restaurant_daily_menu_items") {
    const rows = await db
      .update(restaurantDailyMenuItemsTable)
      .set({
        reviewStatus: rej.reviewStatus,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(restaurantDailyMenuItemsTable.id, entityId),
        inArray(restaurantDailyMenuItemsTable.reviewStatus, [...ITEM_REJECTABLE]),
      ))
      .returning({ id: restaurantDailyMenuItemsTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "autoparts_stores") {
    const rows = await db
      .update(autopartsStoresTable)
      .set({
        status: "rejected",
        verified: false,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(autopartsStoresTable.id, entityId),
        inArray(autopartsStoresTable.status, [...BUSINESS_REJECTABLE]),
      ))
      .returning({ id: autopartsStoresTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "autoparts_listings") {
    const rows = await db
      .update(autopartsListingsTable)
      .set({
        reviewStatus: rej.reviewStatus,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(autopartsListingsTable.id, entityId),
        inArray(autopartsListingsTable.reviewStatus, [...ITEM_REJECTABLE]),
      ))
      .returning({ id: autopartsListingsTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "wholesale_warehouses") {
    const rows = await db
      .update(wholesaleWarehousesTable)
      .set({
        verificationStatus: "rejected",
        verifiedAt: null,
        verifiedBy: null,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(wholesaleWarehousesTable.id, entityId),
        inArray(wholesaleWarehousesTable.verificationStatus, [...WAREHOUSE_REJECTABLE]),
      ))
      .returning({ id: wholesaleWarehousesTable.id });
    return rejectOrConflict(rows);
  }

  if (entityTable === "wholesale_products") {
    const rows = await db
      .update(wholesaleProductsTable)
      .set({
        reviewStatus: rej.reviewStatus,
        rejectionReason: rej.rejectionReason,
        rejectedAt: rej.rejectedAt,
        rejectedBy: rej.rejectedBy,
        autoApproveAt: null,
        updatedAt: now,
      } as any)
      .where(and(
        eq(wholesaleProductsTable.id, entityId),
        inArray(wholesaleProductsTable.reviewStatus, [...ITEM_REJECTABLE]),
      ))
      .returning({ id: wholesaleProductsTable.id });
    return rejectOrConflict(rows);
  }

  return { ok: false, status: 400, error: "Unsupported entity table" };
}
