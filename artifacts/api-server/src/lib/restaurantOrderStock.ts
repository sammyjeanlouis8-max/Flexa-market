import { eq, sql } from "drizzle-orm";
import { db, restaurantOrderItemsTable, restaurantOrdersTable } from "@workspace/db";
import { logger } from "./logger";

/** Return reserved portions once. Safe to call from cancel, reject, and failed payment. */
export async function releaseRestaurantOrderStock(orderId: number): Promise<void> {
  const [order] = await db
    .select({
      id: restaurantOrdersTable.id,
      stockReleased: restaurantOrdersTable.stockReleased,
    })
    .from(restaurantOrdersTable)
    .where(eq(restaurantOrdersTable.id, orderId))
    .limit(1);
  if (!order || order.stockReleased) return;

  const claimed = await db
    .update(restaurantOrdersTable)
    .set({ stockReleased: true, updatedAt: new Date() })
    .where(sql`${restaurantOrdersTable.id} = ${orderId} AND coalesce(${restaurantOrdersTable.stockReleased}, false) = false`)
    .returning({ id: restaurantOrdersTable.id });
  if (!claimed.length) return;

  const items = await db
    .select({
      dailyMenuItemId: restaurantOrderItemsTable.dailyMenuItemId,
      quantity: restaurantOrderItemsTable.quantity,
    })
    .from(restaurantOrderItemsTable)
    .where(eq(restaurantOrderItemsTable.orderId, orderId));

  for (const item of items) {
    if (!item.dailyMenuItemId || item.quantity <= 0) continue;
    try {
      await db.execute(sql`
        UPDATE restaurant_daily_menu_items
           SET sold_count = GREATEST(0, sold_count - ${item.quantity}),
               sold_out = CASE
                 WHEN available_portions IS NULL THEN sold_out
                 ELSE GREATEST(0, sold_count - ${item.quantity}) >= available_portions
               END,
               updated_at = NOW()
         WHERE id = ${item.dailyMenuItemId}
           AND available_portions IS NOT NULL
      `);
    } catch (err) {
      logger.warn({ err, orderId, itemId: item.dailyMenuItemId }, "restaurant stock release failed");
    }
  }
}
