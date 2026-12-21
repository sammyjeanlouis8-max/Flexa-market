import { db, listingsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { isStripeOnlySellerCountry, isStripeOnlySale, getNewSaleStripeCountry, requireActiveStripeDestination } from "./usSellerPayoutPolicy";

export const NEW_SALE_PAYOUT_ERROR = "Vandè a poko gen yon kont Stripe ki pare pou resevwa lajan lavant sa a. Pa gen lòd ki kreye ni debi nan bous ou.";

/** Call before payment/session creation or wallet debit, and freeze the result on the new order. */
export async function requireNewSalePayout(
  listing: { sellerId: number; country?: string | null; requiresStripePayout?: boolean | null },
  verifyOwner = false,
): Promise<boolean> {
  const [seller] = await db.select({
    country: usersTable.country,
    stripeAccountId: usersTable.stripeAccountId,
  }).from(usersTable).where(eq(usersTable.id, listing.sellerId));
  if (!seller) throw new Error("SELLER_NOT_FOUND");
  const required = !!listing.requiresStripePayout || isStripeOnlySale(seller.country, listing.country);
  if (required) {
    const country = getNewSaleStripeCountry(seller.country, listing.country) ?? null;
    if (verifyOwner) await requireActiveStripeDestination(seller.stripeAccountId, country, listing.sellerId);
    else await requireActiveStripeDestination(seller.stripeAccountId, country);
  }
  return required;
}

// Recheck the same geography before releasing or retrying escrow. Never
// interpret missing listing geography as permission to skip validation.
export async function verifySettlementDestination(
  seller: { country: string | null; stripeAccountId: string | null } | undefined,
  listingId: number | null,
) {
  if (!seller?.stripeAccountId) throw new Error("STRIPE_SETUP_REQUIRED");
  const [listing] = !isStripeOnlySellerCountry(seller.country) && listingId
    ? await db.select({ country: listingsTable.country }).from(listingsTable).where(eq(listingsTable.id, listingId))
    : [];
  const country = getNewSaleStripeCountry(seller.country, listing?.country);
  await requireActiveStripeDestination(seller.stripeAccountId, country ?? null);
}
