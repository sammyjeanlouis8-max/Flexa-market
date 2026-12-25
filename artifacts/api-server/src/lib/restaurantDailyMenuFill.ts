import { and, eq } from "drizzle-orm";
import {
  db,
  restaurantDailyMenuItemsTable,
  restaurantDailyMenusTable,
  restaurantDishModelsTable,
  restaurantOpeningHoursTable,
  restaurantsTable,
} from "@workspace/db";
import { localYmd } from "./restaurantSchedule";
import { toMinorUnits } from "./restaurantMoney";
import { resolvePublicDishCategory } from "./restaurantCountryCuisines";


function weekdayFromYmd(ymd: string): number {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * If a published restaurant has available dish models but no items on today's
 * menu, publish those existing dishes for the restaurant's open hours.
 * This does not invent dishes.
 */
export async function ensureTodayMenuFromAvailableDishes(
  restaurant: typeof restaurantsTable.$inferSelect,
  menuDate = localYmd(restaurant.timezone),
): Promise<void> {
  const [existingMenu] = await db
    .select()
    .from(restaurantDailyMenusTable)
    .where(and(
      eq(restaurantDailyMenusTable.restaurantId, restaurant.id),
      eq(restaurantDailyMenusTable.menuDate, menuDate),
    ))
    .limit(1);

  if (existingMenu) {
    const existingItems = await db
      .select({ id: restaurantDailyMenuItemsTable.id })
      .from(restaurantDailyMenuItemsTable)
      .where(eq(restaurantDailyMenuItemsTable.dailyMenuId, existingMenu.id))
      .limit(1);
    if (existingItems.length) return;
  }

  const dishes = await db
    .select()
    .from(restaurantDishModelsTable)
    .where(and(
      eq(restaurantDishModelsTable.restaurantId, restaurant.id),
      eq(restaurantDishModelsTable.isDeleted, false),
      eq(restaurantDishModelsTable.defaultAvailable, true),
    ));

  const usable = dishes.filter((dish) => Array.isArray(dish.photos) && dish.photos.length > 0);
  if (!usable.length) return;

  const hours = await db
    .select()
    .from(restaurantOpeningHoursTable)
    .where(eq(restaurantOpeningHoursTable.restaurantId, restaurant.id));
  const todayHours = hours.find((row) => row.weekday === weekdayFromYmd(menuDate));
  if (todayHours?.isClosed) return;
  const availableFrom = todayHours?.openTime || "08:00";
  const availableUntil = todayHours?.closeTime || "20:00";

  const menu = existingMenu ?? (await db.insert(restaurantDailyMenusTable).values({
    restaurantId: restaurant.id,
    menuDate,
    title: "",
  }).returning())[0];

  for (const dish of usable) {
    const currency = dish.currency || "USD";
    await db.insert(restaurantDailyMenuItemsTable).values({
      dailyMenuId: menu.id,
      restaurantId: restaurant.id,
      dishModelId: dish.id,
      name: dish.name,
      description: dish.description,
      photos: dish.photos,
      price: dish.price,
      priceMinor: dish.priceMinor || toMinorUnits(dish.price, currency),
      currency,
      category: resolvePublicDishCategory(dish.category, dish.name, restaurant.country),
      ingredients: dish.ingredients,
      allergens: dish.allergens,
      availableFrom,
      availableUntil,
      acceptsReservations: restaurant.acceptsReservations !== false,
      reviewStatus: "approved",
    });
  }
}
