import { pgTable, integer, text, jsonb, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { userAddressesTable } from "./user_addresses";

/** Private seller delivery settings; not part of public users/listings serialization. */
export const marketDeliverySettingsTable = pgTable("market_delivery_settings", {
  sellerId: integer("seller_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  // Removing an origin invalidates the config rather than erasing previous orders.
  originAddressId: integer("origin_address_id").references(
    () => userAddressesTable.id,
    { onDelete: "set null" },
  ),
  country: text("country").notNull(),
  currency: text("currency").notNull(),
  policy: jsonb("policy").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
