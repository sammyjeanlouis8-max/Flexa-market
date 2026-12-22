import { isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";
import type { Request } from "express";
import { db, listingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";

// Only the browser checkout has a trusted web origin. This is a channel
// restriction in addition to authentication and listing ownership checks.
export function webBoostCheckout(req: Request): boolean {
  const origin = req.get("origin");
  if (!origin || isStoreNativeApp(req.get("user-agent")) || /android|ios|native/i.test(req.get("x-client-platform") || "")) return false;
  try {
    const url = new URL(origin);
    return url.origin === origin && (
      (url.protocol === "https:" && ["flexamarket.com", "www.flexamarket.com"].includes(url.hostname)) ||
      origin === process.env.WEB_APP_ORIGIN ||
      (process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname))
    );
  } catch {
    return false;
  }
}

export class CampaignConflict extends Error {}

export async function lockBoostListing(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  id: number,
  seller: number,
) {
  const [row] = await tx.select().from(listingsTable).where(eq(listingsTable.id, id)).for("update");
  if (!row || row.sellerId !== seller || row.moderationStatus !== "approved" ||
      !["hidden", "available"].includes(row.status) ||
      ["suspended", "archived", "rejected"].includes(row.lifecycleStatus ?? "") ||
      (row.isBoosted && row.boostExpiresAt && row.boostExpiresAt > new Date())) {
    throw new CampaignConflict("Listing unavailable or already boosted");
  }
  return row;
}
