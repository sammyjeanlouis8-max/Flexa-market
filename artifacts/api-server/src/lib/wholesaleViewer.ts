import { and, eq, inArray } from "drizzle-orm";
import { db, usersTable, wholesaleTeamMembersTable, wholesaleSellerSettingsTable } from "@workspace/db";

export async function loadShowStockBySellerIds(sellerIds: number[]): Promise<Map<number, boolean>> {
  const unique = [...new Set(sellerIds.filter((id) => Number.isFinite(id) && id > 0))];
  const map = new Map<number, boolean>();
  for (const id of unique) map.set(id, true);
  if (!unique.length) return map;
  const rows = await db
    .select({
      sellerId: wholesaleSellerSettingsTable.sellerId,
      showStock: wholesaleSellerSettingsTable.showStock,
    })
    .from(wholesaleSellerSettingsTable)
    .where(inArray(wholesaleSellerSettingsTable.sellerId, unique));
  for (const row of rows) map.set(row.sellerId, row.showStock !== false);
  return map;
}

export async function wholesaleManagedSellerIds(userId: number): Promise<number[]> {
  // Catalog write requires an accepted membership row — never notification isRead.
  const memberships = await db
    .select({ sellerId: wholesaleTeamMembersTable.sellerId })
    .from(wholesaleTeamMembersTable)
    .where(and(
      eq(wholesaleTeamMembersTable.memberUserId, userId),
      eq(wholesaleTeamMembersTable.status, "active"),
    ));
  // Store managers (users.managed_seller_id) must manage that seller’s catalog too.
  const [me] = await db
    .select({ managedSellerId: usersTable.managedSellerId })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  const managed = Number(me?.managedSellerId ?? 0);
  return [
    ...new Set(
      [
        userId,
        ...(managed > 0 ? [managed] : []),
        ...memberships.map((row) => row.sellerId).filter((id) => id > 0),
      ].filter((id) => Number.isFinite(id) && id > 0),
    ),
  ];
}

/** True when the viewer owns or manages this product (seller, warehouse seller, or store manager). */
export async function viewerOwnsWholesaleProduct(opts: {
  userId: number | null | undefined;
  productSellerId: number;
  warehouseSellerId?: number | null;
}): Promise<boolean> {
  const uid = Number(opts.userId ?? 0);
  if (!(uid > 0)) return false;
  const productSellerId = Number(opts.productSellerId ?? 0);
  const warehouseSellerId = Number(opts.warehouseSellerId ?? 0);
  const managed = await wholesaleManagedSellerIds(uid);
  if (productSellerId > 0 && managed.includes(productSellerId)) return true;
  if (warehouseSellerId > 0 && managed.includes(warehouseSellerId)) return true;
  return false;
}
