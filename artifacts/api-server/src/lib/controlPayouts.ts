import type { Request, Response } from "express";
import { and, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db, transactionsTable as tx, usersTable as seller } from "@workspace/db";
import {
  getAdminScopeCities,
  getAdminScopeCountries,
  hasGlobalCountryAdminScope,
  listingInAdminScope,
} from "./adminScope";
import { sellerSettlementUsd } from "./escrowSettlement";
import { isPayoutBlocked } from "./settlementEligibility";

// Read-only projection of funded purchases. A status here is never authorization to release funds.
export async function readControlPayouts(req: Request, res: Response): Promise<void> {
  return queryControlPayouts(db, req, res);
}

export async function queryControlPayouts(
  store: Pick<typeof db, "select">,
  req: Request,
  res: Response,
): Promise<void> {
  const admin = req.user!;
  const country = typeof req.query.country === "string" ? req.query.country.trim() : "";
  const before = Number(req.query.before ?? 0);
  if (!Number.isSafeInteger(before) || before < 0 || country.length > 80) {
    res.status(400).json({ error: "Invalid payout filter" });
    return;
  }
  const filters = [
    eq(tx.type, "purchase"),
    eq(tx.paymentStatus, "completed"),
    isNotNull(tx.sellerUserId),
    ne(tx.sellerUserId, tx.userId),
  ];
  if (!admin.isSuperAdmin && !hasGlobalCountryAdminScope(admin)) {
    const countries = getAdminScopeCountries(admin);
    const cities = getAdminScopeCities(admin);
    const local = admin.adminScopeCity || admin.adminScopeDepartment;
    if (!countries.length || (country && !countries.includes(country)) || (local && !cities.length)) {
      res.status(403).json({ error: "Outside assigned scope" });
      return;
    }
    filters.push(inArray(tx.listingCountry, countries));
    if (local) filters.push(inArray(tx.shippingCity, cities));
  }
  if (country) filters.push(eq(tx.listingCountry, country));
  if (before) filters.push(sql`${tx.id} < ${before}`);

  const rows = await store
    .select({
      id: tx.id,
      country: tx.listingCountry,
      city: tx.shippingCity,
      sellerName: seller.name,
      sellerAvatar: seller.avatar,
      amount: tx.amount,
      currency: tx.currency,
      commission: tx.commissionAmount,
      sellerEarnings: tx.sellerEarnings,
      deliveryMethod: tx.deliveryMethod,
      deliveryFeeUsd: tx.deliveryFeeUsd,
      orderStatus: tx.orderStatus,
      settlement: tx.settlementStatus,
      paid: tx.escrowReleased,
      createdAt: tx.createdAt,
      deliveredAt: tx.deliveredAt,
      paidAt: tx.escrowReleasedAt,
      scheduled: tx.autoReleaseAt,
      handoff: sql<boolean>`exists(select 1 from market_handoffs where order_id=${tx.id})`,
      held: sql<boolean>`exists(select 1 from market_handoffs where order_id=${tx.id} and claim='open')
      or exists(select 1 from settlement_recovery_reservations where transaction_id=${tx.id} and status='pending' and kind in ('refund','dispute'))
      or exists(select 1 from stripe_refund_ledger where transaction_id=${tx.id}
        and provider_status in ('succeeded','pending','processing','approval_required','reconciliation_required'))`,
    })
    .from(tx)
    .innerJoin(seller, eq(tx.sellerUserId, seller.id))
    .where(and(...filters))
    .orderBy(desc(tx.id))
    .limit(51);

  const items = rows
    .slice(0, 50)
    .filter((row) => listingInAdminScope(admin, row))
    .map((row) => {
      const blocked =
        row.held ||
        isPayoutBlocked(row.orderStatus, "completed") ||
        ["failed", "legacy_review", "blocked", "reversed"].includes(row.settlement);
      const status = row.paid ? "paid" : blocked ? "blocked" : "pending";
      // Never present a delivery fee in USD as a different currency, or reconstruct missing financial data.
      let net: number | null = null,
        shipping: number | null = null;
      if (row.sellerEarnings != null && row.currency.toUpperCase() === "USD") {
        try {
          net = sellerSettlementUsd(row);
          shipping = (Math.round(net * 100) - Math.round(row.sellerEarnings * 100)) / 100;
        } catch {
          net = null;
        }
      }
      return {
        id: row.id,
        orderRef: "BZH-" + String(row.id).padStart(6, "0"),
        status,
        net,
        shipping,
        sellerName: row.sellerName,
        sellerAvatar: row.sellerAvatar,
        amount: row.amount,
        commission: row.commission,
        currency: row.currency,
        createdAt: row.createdAt,
        deliveredAt: row.deliveredAt,
        paidAt: row.paidAt,
        scheduled: status === "pending" ? row.scheduled : null,
        handoff: row.handoff,
        orderStatus: row.orderStatus,
        settlement: row.settlement,
      };
    });
  res.json({ items, next: rows.length > 50 ? rows[49]!.id : null });
}
