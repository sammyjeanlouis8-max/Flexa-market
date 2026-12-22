import { eq, sql } from "drizzle-orm";
import { db, restaurantOrderItemsTable, restaurantOrdersTable } from "@workspace/db";

type OrderTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Keep the order transition, release marker and all portion updates atomic. */
export async function releaseRestaurantOrderStock(orderId: number, transaction?: OrderTransaction): Promise<void> {
  if (!transaction) {
    return db.transaction(tx => releaseRestaurantOrderStock(orderId, tx));
  }
  const [claimed] = await transaction.update(restaurantOrdersTable)
    .set({ stockReleased: true, updatedAt: new Date() })
    .where(sql`${restaurantOrdersTable.id} = ${orderId} AND coalesce(${restaurantOrdersTable.stockReleased}, false) = false`)
    .returning({ restaurantId: restaurantOrdersTable.restaurantId });
  if (!claimed) return;

  // Match checkout's lock order even when the same dish has several variants.
  const items = await transaction.select({
    dailyMenuItemId: restaurantOrderItemsTable.dailyMenuItemId,
    quantity: sql<number>`sum(${restaurantOrderItemsTable.quantity})::int`,
  }).from(restaurantOrderItemsTable)
    .where(eq(restaurantOrderItemsTable.orderId, orderId))
    .groupBy(restaurantOrderItemsTable.dailyMenuItemId)
    .orderBy(restaurantOrderItemsTable.dailyMenuItemId);

  for (const item of items) {
    if (!item.dailyMenuItemId || item.quantity <= 0) continue;
    await transaction.execute(sql`
      UPDATE restaurant_daily_menu_items
         SET sold_count = GREATEST(0, sold_count - ${item.quantity}),
             sold_out = CASE WHEN sold_count >= available_portions
               THEN GREATEST(0, sold_count - ${item.quantity}) >= available_portions
               ELSE sold_out END,
             updated_at = NOW()
       WHERE id = ${item.dailyMenuItemId}
         AND restaurant_id = ${claimed.restaurantId}
         AND available_portions IS NOT NULL
    `);
  }
}
