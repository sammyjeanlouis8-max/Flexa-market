import { Router } from "express";
import {
  db, usersTable, transactionsTable, promoWalletTable,
  walletTransactionsTable, notificationsTable,
} from "@workspace/db";
import { and, eq, notInArray, sql } from "drizzle-orm";
import { requireAuth, requireAdmin } from "../middlewares/auth";
import { sendPushToUser } from "../lib/push";
import { sendExpoPushToUser } from "../lib/expo-push";
import { logger } from "../lib/logger";
import { sendEmail } from "../lib/email";
import { returnRequestedSellerEmail, returnStatusBuyerEmail } from "../lib/emailTemplates";
import { getStripeClient } from "../lib/stripeClient";
import { getReturnWindowDays } from "../lib/internationalShipping";

const router = Router();

type SqlRow = Record<string, unknown>;

async function queryRows(query: Parameters<typeof db.execute>[0]): Promise<SqlRow[]> {
  const result = await db.execute(query);
  return result.rows as SqlRow[];
}

const VALID_REASONS = [
  "not_as_described",
  "damaged",
  "wrong_item",
  "defective",
  "not_received",
  "changed_mind",
] as const;

// ─── POST /api/orders/:id/return — buyer opens return request ─────────────────

router.post("/orders/:id/return", requireAuth, async (req, res): Promise<void> => {
  const orderId = parseInt(String(req.params.id ?? ""), 10);
  if (!orderId) { res.status(400).json({ error: "Invalid order id" }); return; }

  const { reason, description } = req.body ?? {};
  if (!VALID_REASONS.includes(reason)) {
    res.status(400).json({ error: "Rezon pa valid" }); return;
  }
  const desc = String(description ?? "").trim();
  if (desc.length < 10) {
    res.status(400).json({ error: "Deskripsyon obligatwa (omwen 10 karaktè)" }); return;
  }

  // Serialize eligibility and return creation with the settlement worker and
  // other return requests. Never check for a duplicate outside this row lock.
  const opened = await db.transaction(async q => {
    const [tx] = await q.select().from(transactionsTable)
      .where(eq(transactionsTable.id, orderId)).for("update");
    if (!tx) return { ok: false as const, status: 404, body: { error: "Kòmand pa jwenn" } };
    if (tx.userId !== req.userId) return { ok: false as const, status: 403, body: { error: "Sèlman achetè a ka mande retou" } };
    const final = await q.execute(sql`SELECT 1 FROM market_handoffs WHERE order_id = ${orderId} AND final_at IS NOT NULL`);
    if (final.rows.length) return { ok: false as const, status: 409, body: { error: "Kòmann nan deja konfime.", code: "FINAL_HANDOFF" } };
    if (tx.orderStatus !== "completed") {
      return { ok: false as const, status: 409, body: { error: "Retou sèlman disponib pou kòmand ki konplète" } };
    }
    if (tx.listingCountry === "Haiti" || tx.listingCountry === "Dominican Republic") {
      return { ok: false as const, status: 409, body: { error: "Retou pa disponib pou livrezon lokal (Ayiti / RD)" } };
    }
    const countryWindow = getReturnWindowDays(tx.listingCountry ?? "");
    if (countryWindow === 0) {
      return { ok: false as const, status: 409, body: { error: `Retou pa disponib pou peyi ${tx.listingCountry ?? "sa a"} — vant final` } };
    }
    const releaseDate = tx.escrowReleasedAt ?? tx.deliveredAt ?? tx.buyerConfirmedAt;
    if (!releaseDate) return { ok: false as const, status: 409, body: { error: "Kòmand pa livré toujou" } };
    const daysSince = (Date.now() - new Date(releaseDate).getTime()) / 86400000;
    if (!Number.isFinite(daysSince) || daysSince < 0 || daysSince > countryWindow) {
      return { ok: false as const, status: 409, body: { error: `Delè retou pa valid (limit ${countryWindow} jou pou ${tx.listingCountry ?? "peyi sa"})` } };
    }
    const existing = await q.execute(sql`SELECT id FROM order_returns WHERE order_id = ${orderId} AND status NOT IN ('admin_rejected') LIMIT 1`);
    if (existing.rows.length) {
      return { ok: false as const, status: 409, body: { error: "Yon demann retou deja egziste pou kòmand sa a", returnId: existing.rows[0]?.id } };
    }
    const inserted = await q.execute(sql`INSERT INTO order_returns (order_id, buyer_id, seller_id, reason, description, status, refund_amount)
        VALUES (${orderId}, ${req.userId}, ${tx.sellerUserId ?? null}, ${reason}, ${desc}, 'requested', ${tx.amount})
        RETURNING id`);
    const returnId = Number(inserted.rows[0]?.id);
    if (!Number.isSafeInteger(returnId) || returnId <= 0) throw new Error("Return insert did not produce a valid id");
    return { ok: true as const, tx, returnId };
  });
  if (!opened.ok) { res.status(opened.status).json(opened.body); return; }
  const { tx, returnId } = opened;

  if (tx.sellerUserId) {
    await db.insert(notificationsTable).values({
      userId: tx.sellerUserId,
      actorId: req.userId!,
      type: "return_requested" as any,
      listingId: tx.listingId ?? undefined,
    }).catch(() => {});
    void sendPushToUser(tx.sellerUserId, {
      title: "Demann retou resevwa",
      body: `Achetè a mande retou pou kòmand #${orderId}. Reponn nan 48 èdtan.`,
      url: `/orders/${orderId}`,
      tag: `return-${returnId}`,
    });
    void sendExpoPushToUser(tx.sellerUserId, {
      title: "Demann retou resevwa 📦",
      body: `Achetè a mande retou pou kòmand #${orderId}. Reponn nan 48 èdtan.`,
      data: { url: `/orders/${orderId}` }, sound: "default",
    });
    // Fire-and-forget: notify seller by email too
    void (async () => {
      const [sellerUser] = await db.select({ email: usersTable.email, name: usersTable.name }).from(usersTable).where(eq(usersTable.id, tx.sellerUserId!));
      if (sellerUser?.email) {
        const tpl = returnRequestedSellerEmail({ sellerName: sellerUser.name ?? "Vandè", orderId, listingTitle: `Kòmand #${orderId}`, reason, returnId: returnId as number });
        await sendEmail({ to: sellerUser.email, ...tpl });
      }
    })();
  }

  logger.info({ returnId, orderId, buyerId: req.userId, reason }, "Return request created");
  res.json({ ok: true, returnId });
});

// ─── GET /api/orders/:id/return — get return info for an order ───────────────

router.get("/orders/:id/return", requireAuth, async (req, res): Promise<void> => {
  const orderId = parseInt(String(req.params.id ?? ""), 10);
  if (!orderId) { res.status(400).json({ error: "Invalid order id" }); return; }

  const [tx] = await db
    .select({ userId: transactionsTable.userId, sellerUserId: transactionsTable.sellerUserId })
    .from(transactionsTable)
    .where(eq(transactionsTable.id, orderId));
  if (!tx) { res.status(404).json({ error: "Order not found" }); return; }

  const isParty = tx.userId === req.userId || tx.sellerUserId === req.userId;
  const isAdmin = req.user?.isAdmin || req.user?.isSuperAdmin;
  if (!isParty && !isAdmin) { res.status(403).json({ error: "Access denied" }); return; }

  const rows = await queryRows(
    sql`SELECT * FROM order_returns WHERE order_id = ${orderId} ORDER BY created_at DESC LIMIT 1`,
  );
  res.json(rows[0] ?? null);
});

// ─── POST /api/returns/:returnId/seller-respond — seller accepts or rejects ──

router.post("/returns/:returnId/seller-respond", requireAuth, async (req, res): Promise<void> => {
  const returnId = parseInt(String(req.params.returnId ?? ""), 10);
  if (!returnId) { res.status(400).json({ error: "Invalid return id" }); return; }

  const { decision, note, returnAddress } = req.body ?? {};
  if (!["accept", "reject"].includes(decision)) {
    res.status(400).json({ error: "decision dwe 'accept' oswa 'reject'" }); return;
  }

  const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
  const address = decision === "accept" ? {
    recipientName: clean(returnAddress?.recipientName, 150),
    phone: clean(returnAddress?.phone, 40),
    line1: clean(returnAddress?.line1, 200),
    line2: clean(returnAddress?.line2, 200),
    city: clean(returnAddress?.city, 100),
    state: clean(returnAddress?.state, 100),
    postalCode: clean(returnAddress?.postalCode, 30),
    country: clean(returnAddress?.country, 100),
    instructions: clean(returnAddress?.instructions, 500),
  } : null;
  if (decision === "accept" && (!address?.recipientName || !address.phone || !address.line1 || !address.city || !address.state || !address.postalCode || !address.country)) {
    res.status(400).json({ error: "Ranpli non, telefòn, adrès, vil, rejyon, kòd postal ak peyi pou retou a" }); return;
  }

  const rows = await queryRows(
    sql`SELECT r.*, t.seller_user_id as tx_seller_id, t.listing_id, r.order_id
        FROM order_returns r
        JOIN transactions t ON t.id = r.order_id
        WHERE r.id = ${returnId} LIMIT 1`,
  );
  const ret = rows[0];
  if (!ret) { res.status(404).json({ error: "Return not found" }); return; }
  if (Number(ret.tx_seller_id) !== req.userId) { res.status(403).json({ error: "Sèlman vandè a ka reponn" }); return; }
  if (String(ret.status) !== "requested") { res.status(409).json({ error: "Demann sa a deja reponn" }); return; }

  const newStatus = decision === "accept" ? "seller_accepted" : "seller_rejected";
  const noteVal = String(note ?? "").trim();
  const updated = await queryRows(
    decision === "accept"
      ? sql`UPDATE order_returns
            SET status = ${newStatus}, seller_note = ${noteVal}, seller_responded_at = NOW(),
                return_recipient_name = ${address!.recipientName}, return_phone = ${address!.phone},
                return_address_line1 = ${address!.line1}, return_address_line2 = ${address!.line2 || null},
                return_city = ${address!.city}, return_state = ${address!.state},
                return_postal_code = ${address!.postalCode}, return_country = ${address!.country},
                return_instructions = ${address!.instructions || null}
            WHERE id = ${returnId} AND status = 'requested'
            RETURNING id`
      : sql`UPDATE order_returns
            SET status = ${newStatus}, seller_note = ${noteVal}, seller_responded_at = NOW()
            WHERE id = ${returnId} AND status = 'requested'
            RETURNING id`,
  );
  if (updated.length === 0) {
    res.status(409).json({ error: "Demann sa a deja reponn" }); return;
  }

  await db.insert(notificationsTable).values({
    userId: Number(ret.buyer_id),
    actorId: req.userId!,
    type: (decision === "accept" ? "return_accepted" : "return_rejected") as any,
    listingId: ret.listing_id != null ? Number(ret.listing_id) : undefined,
  }).catch(() => {});

  void sendPushToUser(Number(ret.buyer_id), {
    title: decision === "accept" ? "Retou aksepte!" : "Retou refize",
    body: decision === "accept"
      ? `Vandè a aksepte demann retou ou pou kòmand #${ret.order_id}. Voye atik la tounen.`
      : `Vandè a refize retou ou pou kòmand #${ret.order_id}. Kontakte sipò si ou pa dakò.`,
    url: `/orders/${ret.order_id}`,
    tag: `return-${returnId}`,
  });
  void sendExpoPushToUser(Number(ret.buyer_id), {
    title: decision === "accept" ? "Retou aksepte! ✅" : "Retou refize ❌",
    body: decision === "accept"
      ? `Vandè a aksepte demann retou ou pou kòmand #${ret.order_id}.`
      : `Vandè a refize retou ou pou kòmand #${ret.order_id}.`,
    data: { url: `/orders/${ret.order_id}` }, sound: "default",
  });

  // Fire-and-forget email to buyer
  void (async () => {
    const [buyerUser] = await db.select({ email: usersTable.email, name: usersTable.name }).from(usersTable).where(eq(usersTable.id, Number(ret.buyer_id)));
    if (buyerUser?.email) {
      const tpl = returnStatusBuyerEmail({ buyerName: buyerUser.name ?? "Achetè", orderId: Number(ret.order_id), listingTitle: `Kòmand #${ret.order_id}`, status: decision === "accept" ? "seller_accepted" : "seller_rejected", note: noteVal || undefined });
      await sendEmail({ to: buyerUser.email, ...tpl });
    }
  })();

  res.json({ ok: true, status: newStatus });
});

// ─── POST /api/returns/:returnId/buyer-ship — buyer marks return shipped ─────

router.post("/returns/:returnId/buyer-ship", requireAuth, async (req, res): Promise<void> => {
  const returnId = parseInt(String(req.params.returnId ?? ""), 10);
  if (!returnId) { res.status(400).json({ error: "Invalid return id" }); return; }

  const { trackingNumber, carrier } = req.body ?? {};

  const rows = await queryRows(
    sql`SELECT r.*, t.seller_user_id as tx_seller_id, r.order_id
        FROM order_returns r
        JOIN transactions t ON t.id = r.order_id
        WHERE r.id = ${returnId} LIMIT 1`,
  );
  const ret = rows[0];
  if (!ret) { res.status(404).json({ error: "Return not found" }); return; }
  if (Number(ret.buyer_id) !== req.userId) { res.status(403).json({ error: "Sèlman achetè a ka fè sa" }); return; }
  if (String(ret.status) !== "seller_accepted") {
    res.status(409).json({ error: "Vandè dwe aksepte retou a an premye" }); return;
  }

  await db.execute(
    sql`UPDATE order_returns
        SET status = 'buyer_shipped',
            return_tracking_number = ${String(trackingNumber ?? "").trim() || null},
            return_carrier = ${String(carrier ?? "").trim() || null},
            buyer_shipped_at = NOW()
        WHERE id = ${returnId}`,
  );

  if (ret.tx_seller_id) {
    void sendPushToUser(Number(ret.tx_seller_id), {
      title: "Atik retou voye",
      body: `Achetè a voye atik la tounen${trackingNumber ? ` (${carrier} ${trackingNumber})` : ""}. Konfime resepsyon.`,
      url: `/orders/${ret.order_id}`,
      tag: `return-${returnId}`,
    });
    void sendExpoPushToUser(Number(ret.tx_seller_id), {
      title: "Atik retou voye 📬",
      body: `Achetè a voye atik la tounen. Konfime resepsyon.`,
      data: { url: `/orders/${ret.order_id}` }, sound: "default",
    });
  }

  res.json({ ok: true, status: "buyer_shipped" });
});

// ─── POST /api/admin/returns/:returnId/decide — admin approves or rejects ────

router.post("/admin/returns/:returnId/decide", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const returnId = parseInt(String(req.params.returnId ?? ""), 10);
  if (!returnId) { res.status(400).json({ error: "Invalid return id" }); return; }

  const { decision, note } = req.body ?? {};
  if (!["approve", "reject"].includes(decision)) {
    res.status(400).json({ error: "decision dwe 'approve' oswa 'reject'" }); return;
  }

  // ── Step 1: read full record + tx data ──────────────────────────────────────
  const rows = await queryRows(
    sql`SELECT r.*,
          t.seller_user_id           AS tx_seller_id,
          t.amount                   AS tx_amount,
          t.listing_id,
          t.payment_method           AS tx_payment_method,
          t.stripe_payment_intent_id AS tx_stripe_pi,
          t.order_status             AS tx_order_status,
          t.payment_status           AS tx_payment_status,
          t.settlement_status        AS tx_settlement_status,
          t.escrow_released          AS tx_escrow_released
        FROM order_returns r
        JOIN transactions t ON t.id = r.order_id
        WHERE r.id = ${returnId} LIMIT 1`,
  );
  const ret = rows[0];
  if (!ret) { res.status(404).json({ error: "Return not found" }); return; }

  const ACTIONABLE = ["requested", "seller_accepted", "seller_rejected", "buyer_shipped"];
  const retStatus = String(ret.status);
  if (!ACTIONABLE.includes(retStatus)) {
    res.status(409).json({ error: "Retou deja finalise" }); return;
  }

  // ── Step 2: atomic compare-and-swap lock ─────────────────────────────────
  // Only one concurrent admin request can win this UPDATE. The loser gets 0 rows.
  const lockRows = await queryRows(
    sql`UPDATE order_returns
        SET status = 'processing'
        WHERE id = ${returnId}
          AND status = ${retStatus}
        RETURNING id`,
  );
  if (lockRows.length === 0) {
    res.status(409).json({ error: "Another admin is processing this request. Try again in a moment." }); return;
  }

  const noteVal = String(note ?? "").trim();
  let returnSettlementReserved = false;
  let providerRefundAttempted = false;
  if (decision === "approve") {
    const [reserved] = await db.update(transactionsTable).set({
      // This state is not payout-claimable. It serializes the refund provider
      // call against releaseEscrow's row-locked settlement claim.
      settlementStatus: "refund_processing",
      settlementError: null,
    }).where(and(
      eq(transactionsTable.id, Number(ret.order_id)),
      eq(transactionsTable.settlementStatus, String(ret.tx_settlement_status ?? "")),
      eq(transactionsTable.escrowReleased, false),
      notInArray(transactionsTable.orderStatus, ["cancelled", "refunded", "partially_refunded", "disputed", "returned", "return_refunded"]),
      notInArray(transactionsTable.paymentStatus, ["refunded", "partially_refunded", "disputed", "failed", "cancelled"]),
      notInArray(transactionsTable.settlementStatus, ["processing", "paid", "refund_processing"]),
    )).returning({ id: transactionsTable.id });
    if (!reserved) {
      await db.execute(sql`UPDATE order_returns SET status = ${retStatus} WHERE id = ${returnId} AND status = 'processing'`);
      res.status(409).json({ error: "Payout/refund settlement is already processing; this return requires manual recovery" });
      return;
    }
    returnSettlementReserved = true;
  }

  // ── All post-lock side effects wrapped in try/catch ───────────────────────
  // Guarantees: if ANY operation fails after acquiring the lock, the record is
  // rolled back to its prior status (best-effort) so admin can retry. This
  // prevents records from getting permanently stuck in `processing`.
  try {
    if (decision === "approve") {
      const refundAmount  = parseFloat(String(ret.refund_amount ?? ret.tx_amount ?? 0));
      const buyerId       = Number(ret.buyer_id);
      const isStripeOrder = ret.tx_payment_method === "stripe";
      if (!Number.isFinite(refundAmount) || refundAmount <= 0) throw new Error("Invalid refund amount");
      if (isStripeOrder && !ret.tx_stripe_pi) throw new Error("Missing Stripe PaymentIntent; manual reconciliation required");

      let stripeRefundId: string | null = null;

      if (isStripeOrder) {
        // ── Stripe card payment: real refund with idempotency key ─────────────
        // Duplicate calls (same session) return the same refund object — no double charge.
        try {
          const stripe = await getStripeClient();
          providerRefundAttempted = true;
          const stripeRefund = await stripe.refunds.create(
            {
              payment_intent: String(ret.tx_stripe_pi),
              amount: Math.round(refundAmount * 100),
              reason: "requested_by_customer",
              metadata: { returnId: String(returnId), orderId: String(ret.order_id) },
            },
            { idempotencyKey: `return-approve-${returnId}` },
          );
          stripeRefundId = stripeRefund.id;
          logger.info({ returnId, stripeRefundId, refundAmount, status: stripeRefund.status }, "Stripe refund received");
          if (stripeRefund.status !== "succeeded") {
            await db.execute(sql`UPDATE order_returns SET stripe_refund_id = ${stripeRefundId}, admin_note = ${noteVal} WHERE id = ${returnId} AND status = 'processing'`);
            await db.update(transactionsTable).set({ settlementError: `Stripe refund ${stripeRefund.status ?? "unknown"}; reconciliation required` })
              .where(eq(transactionsTable.id, Number(ret.order_id)));
            res.status(202).json({ ok: false, status: "processing", stripeRefundId, providerStatus: stripeRefund.status });
            return;
          }
        } catch (stripeErr: any) {
          const code: string = stripeErr?.code ?? stripeErr?.raw?.code ?? "";
          // A provider conflict or transport timeout does not prove this return
          // was refunded. Preserve the hold for reconciliation, not a fresh payout.
          throw Object.assign(new Error(stripeErr?.message ?? "Stripe API error"), { isStripe: true, code });
        }
      }

      const refundMethod = isStripeOrder ? "stripe_card" : "wallet";

      // Commit the wallet credit and both final states atomically. A failed write
      // rolls back all local financial changes; provider calls stay outside the DB transaction.
      await db.transaction(async q => {
        // The reservation above permits only an unreleased settlement. No seller
        // proceeds have been paid by this path; a wallet debit would take unrelated
        // funds. Post-release returns remain blocked for explicit recovery.
        if (!isStripeOrder) {
          // ── Atomic idempotent buyer credit (non-Stripe orders only) ──────────
          // Same CTE pattern: ledger INSERT guards the wallet upsert.
          // The INSERT…SELECT…FROM ins means the wallet row is only created/
          // incremented when the ledger row was newly written this call.
          await q.execute(
            sql`WITH ins AS (
                  INSERT INTO wallet_transactions (user_id, type, amount_usd, payment_ref, status, note)
                  VALUES (${buyerId}, 'return_refund', ${refundAmount},
                          ${"return-refund-" + returnId}, 'completed',
                          ${"Ranbousman retou kòmand #" + ret.order_id})
                  ON CONFLICT (payment_ref) WHERE payment_ref IS NOT NULL DO NOTHING
                  RETURNING id
                )
                INSERT INTO promo_wallets (user_id, balance_usd)
                SELECT ${buyerId}, ${refundAmount} FROM ins
                ON CONFLICT (user_id) DO UPDATE
                  SET balance_usd = promo_wallets.balance_usd + EXCLUDED.balance_usd,
                      updated_at  = NOW()`,
          );
        }

        // ── Finalize: mark order + return as refunded ──────────────────────────
        const [finalizedOrder] = await q.update(transactionsTable)
          .set({
            orderStatus: "return_refunded",
            paymentStatus: "refunded",
            settlementStatus: "refunded",
            settlementError: null,
          })
          .where(and(
            eq(transactionsTable.id, Number(ret.order_id)),
            eq(transactionsTable.settlementStatus, "refund_processing"),
            eq(transactionsTable.escrowReleased, false),
          )).returning({ id: transactionsTable.id });
        if (!finalizedOrder) throw new Error("Return settlement reservation lost; reconciliation required");

        const finalizedReturn = await q.execute(
          sql`UPDATE order_returns
              SET status           = 'refunded',
                  admin_note       = ${noteVal},
                  admin_decided_at = NOW(),
                  refunded_at      = NOW(),
                  refund_method    = ${refundMethod},
                  stripe_refund_id = ${stripeRefundId ?? null}
              WHERE id = ${returnId} AND status = 'processing' RETURNING id`,
        );
        if (finalizedReturn.rows.length !== 1) throw new Error("Return reservation lost; reconciliation required");
      });

      const pushBody = refundMethod === "stripe_card"
        ? `Ranbousman $${refundAmount.toFixed(2)} ap vini sou kat ou nan 5 jou ouvrab. Kòmand #${ret.order_id}.`
        : `$${refundAmount.toFixed(2)} ajoute nan pòtfèy FM ou pou retou kòmand #${ret.order_id}.`;

      void sendPushToUser(buyerId, {
        title: refundMethod === "stripe_card" ? "Ranbousman kat akòde! 💳" : "Ranbousman akòde! ✅",
        body: pushBody,
        url: `/orders/${ret.order_id}`,
        tag: `return-${returnId}`,
      });
      void sendExpoPushToUser(buyerId, {
        title: refundMethod === "stripe_card" ? "Ranbousman kat akòde! 💳" : "Ranbousman akòde! ✅",
        body: pushBody,
        data: { url: `/orders/${ret.order_id}` }, sound: "default",
      });

      // Fire-and-forget refund email to buyer
      void (async () => {
        const [buyerUser] = await db.select({ email: usersTable.email, name: usersTable.name }).from(usersTable).where(eq(usersTable.id, buyerId));
        if (buyerUser?.email) {
          const tpl = returnStatusBuyerEmail({ buyerName: buyerUser.name ?? "Achetè", orderId: Number(ret.order_id), listingTitle: `Kòmand #${ret.order_id}`, status: "refunded", refundAmount, refundMethod: refundMethod as "stripe_card" | "wallet" });
          await sendEmail({ to: buyerUser.email, ...tpl });
        }
      })();

      logger.info({ returnId, orderId: ret.order_id, refundAmount, buyerId, refundMethod, stripeRefundId }, "Return approved and refunded");
      res.json({ ok: true, status: "refunded", refundAmount, refundMethod, stripeRefundId });

    } else {
      // ── Reject ─────────────────────────────────────────────────────────────
      await db.execute(
        sql`UPDATE order_returns
            SET status = 'admin_rejected', admin_note = ${noteVal}, admin_decided_at = NOW()
            WHERE id = ${returnId}`,
      );

      void sendPushToUser(Number(ret.buyer_id), {
        title: "Demann retou refize",
        body: `Admin refize demann retou ou pou kòmand #${ret.order_id}.${noteVal ? ` ${noteVal}` : ""}`,
        url: `/orders/${ret.order_id}`,
        tag: `return-${returnId}`,
      });
      void sendExpoPushToUser(Number(ret.buyer_id), {
        title: "Demann retou refize ❌",
        body: `Admin refize demann retou ou pou kòmand #${ret.order_id}.`,
        data: { url: `/orders/${ret.order_id}` }, sound: "default",
      });

      // Fire-and-forget admin-reject email to buyer
      void (async () => {
        const [buyerUser] = await db.select({ email: usersTable.email, name: usersTable.name }).from(usersTable).where(eq(usersTable.id, Number(ret.buyer_id)));
        if (buyerUser?.email) {
          const tpl = returnStatusBuyerEmail({ buyerName: buyerUser.name ?? "Achetè", orderId: Number(ret.order_id), listingTitle: `Kòmand #${ret.order_id}`, status: "admin_rejected", note: noteVal || undefined });
          await sendEmail({ to: buyerUser.email, ...tpl });
        }
      })();

      logger.info({ returnId, orderId: ret.order_id }, "Return rejected by admin");
      res.json({ ok: true, status: "admin_rejected" });
    }

  } catch (err: any) {
    if (returnSettlementReserved && providerRefundAttempted) {
      await db.update(transactionsTable).set({ settlementError: "Stripe return refund requires provider reconciliation" })
        .where(eq(transactionsTable.id, Number(ret.order_id))).catch(() => {});
      logger.error({ returnId, code: err?.code }, "Return refund result uncertain; payment hold preserved");
      res.status(502).json({ error: "Refund requires reconciliation; payout remains blocked" });
      return;
    }
    if (returnSettlementReserved) {
      await db.update(transactionsTable).set({
        settlementStatus: String(ret.tx_settlement_status ?? "pending"),
        settlementError: null,
      }).where(and(
        eq(transactionsTable.id, Number(ret.order_id)),
        eq(transactionsTable.settlementStatus, "refund_processing"),
      )).catch(rbErr => logger.error({ returnId, rbErr: rbErr?.message }, "Settlement rollback also failed"));
    }
    // ── Best-effort rollback: restore prior status so admin can retry ─────────
    await db.execute(
      sql`UPDATE order_returns SET status = ${retStatus} WHERE id = ${returnId} AND status = 'processing'`,
    ).catch(rbErr => logger.error({ returnId, rbErr: rbErr?.message }, "Rollback also failed — manual intervention needed"));

    const isStripe = !!(err as any).isStripe;
    logger.error({ returnId, err: err?.message, isStripe }, "Return decision failed — lock rolled back to prior status");
    res.status(isStripe ? 502 : 500).json({
      error: isStripe
        ? `Stripe refund failed: ${err.message}. Try again.`
        : "System error. Try again in a moment.",
    });
  }
});

// ─── GET /api/admin/returns — list all returns ───────────────────────────────

router.get("/admin/returns", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const statusFilter = req.query.status ? String(req.query.status) : "all";
  const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
  const limit = 20;
  const offset = (page - 1) * limit;

  const baseQuery = sql`
    SELECT r.*,
      u_buyer.name  AS buyer_name,  u_buyer.email  AS buyer_email,
      u_seller.name AS seller_name,
      t.amount      AS order_amount, t.payment_method,
      l.title       AS listing_title
    FROM order_returns r
    JOIN  transactions t  ON t.id  = r.order_id
    LEFT JOIN users u_buyer  ON u_buyer.id  = r.buyer_id
    LEFT JOIN users u_seller ON u_seller.id = r.seller_id
    LEFT JOIN listings l     ON l.id        = t.listing_id
  `;

  const orderPage = sql`ORDER BY r.created_at DESC LIMIT ${limit} OFFSET ${offset}`;

  let rows: SqlRow[];
  let countRows: SqlRow[];

  if (statusFilter !== "all") {
    rows = await queryRows(sql`${baseQuery} WHERE r.status = ${statusFilter} ${orderPage}`);
    countRows = await queryRows(
      sql`SELECT COUNT(*)::int AS total FROM order_returns r WHERE r.status = ${statusFilter}`,
    );
  } else {
    rows = await queryRows(sql`${baseQuery} ${orderPage}`);
    countRows = await queryRows(sql`SELECT COUNT(*)::int AS total FROM order_returns`);
  }

  res.json({ returns: rows, total: Number(countRows[0]?.total ?? 0), page, limit });
});

export default router;
