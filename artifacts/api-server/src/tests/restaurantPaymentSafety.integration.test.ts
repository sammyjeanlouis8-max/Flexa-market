import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";

// Wire the restaurant code to PostgreSQL but never to a Stripe account.
const fake = vi.hoisted(() => ({
  paymentIntents: { create: vi.fn(), retrieve: vi.fn() },
  refunds: { create: vi.fn() },
}));
vi.mock("../lib/stripeClient", () => ({ getStripeClient: async () => fake }));

it.skipIf(!process.env.RESTAURANT_TEST_DB)(
  "does not recharge an uncertain intent or treat an unconfirmed refund as paid out",
  async () => {
    const url = new URL(process.env.RESTAURANT_TEST_DB!);
    if (
      !["localhost", "127.0.0.1"].includes(url.hostname) ||
      url.pathname !== "/restaurant_test"
    )
      throw Error("Expected disposable restaurant_test");
    process.env.DATABASE_URL = url.toString();
    const { pool } = await import("@workspace/db");
    const pay = await import("../lib/restaurantStripe");
    const key = randomUUID();
    const customerId = (
      await pool.query(
        "insert into users(name,email,password_hash,country) values ('Test',$1,'test','Haiti') returning id",
        [key + "@example.invalid"],
      )
    ).rows[0].id;
    const restaurantId = (
      await pool.query(
        "insert into restaurants(owner_id,name,country,city) values ($1,'QA','Haiti','QA') returning id",
        [customerId],
      )
    ).rows[0].id;
    const orderId = (
      await pool.query(
        "insert into restaurant_orders(customer_id,restaurant_id,total_minor,currency) values ($1,$2,1200,'USD') returning id",
        [customerId, restaurantId],
      )
    ).rows[0].id;
    const row = async () =>
      (
        await pool.query("select * from restaurant_orders where id=$1", [
          orderId,
        ])
      ).rows[0];
    const input = {
      customerId,
      restaurantId,
      orderId,
      totalMinor: 1200,
      currency: "USD",
    };
    try {
      const id = "pi_test_" + key;
      fake.paymentIntents.create.mockResolvedValue({
        id,
        client_secret: "fixture",
        status: "requires_payment_method",
      });
      await pay.createRestaurantPaymentIntent(input);
      expect(fake.paymentIntents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 1200,
          currency: "usd",
          metadata: expect.objectContaining({
            flexaModule: "restaurant",
            usesFlexaDrivers: "false",
          }),
        }),
        expect.objectContaining({ idempotencyKey: expect.any(String) }),
      );
      expect(await row()).toMatchObject({
        platform_commission_minor: 0,
        uses_flexa_drivers: false,
      });
      const resume = {
        id, amount: 1200, currency: "usd", status: "requires_payment_method",
        client_secret: "fixture", metadata: fake.paymentIntents.create.mock.calls[0][0].metadata,
      };
      fake.paymentIntents.retrieve.mockResolvedValueOnce(resume);
      expect((await pay.createRestaurantPaymentIntent(input)).clientSecret).toBe("fixture");
      for (const mismatch of [
        { id: "pi_wrong" }, { amount: 100 }, { currency: "eur" },
        ...["flexaModule", "restaurantOrderId", "restaurantId", "customerId"].map(field => ({
          metadata: { ...resume.metadata, [field]: "other" },
        })),
      ]) {
        fake.paymentIntents.retrieve.mockResolvedValueOnce({ ...resume, ...mismatch });
        expect((await pay.createRestaurantPaymentIntent(input)).clientSecret).toBeNull();
      }
      await pay.markRestaurantOrderPaidFromStripe(id, 1200, "");
      expect((await row()).payment_status).not.toBe("paid");
      fake.paymentIntents.retrieve
        .mockRejectedValueOnce(Error("offline"))
        .mockResolvedValueOnce({
          id,
          status: "succeeded",
          amount: 1200,
          currency: "usd",
        });
      for (let i = 0; i < 2; i++)
        expect(
          (await pay.createRestaurantPaymentIntent(input)).clientSecret,
        ).toBeNull();
      expect(fake.paymentIntents.create).toHaveBeenCalledTimes(1);
      await Promise.all([
        pay.markRestaurantOrderPaidFromStripe(id, 1200, "USD"),
        pay.markRestaurantOrderPaidFromStripe(id, 1200, "USD"),
      ]);
      await pay.markRestaurantOrderPaymentFailed(id);
      expect((await row()).payment_status).toBe("paid");
      expect(
        (
          await pool.query(
            "select id from restaurant_notifications where restaurant_id=$1 and type='payment_paid'",
            [restaurantId],
          )
        ).rowCount,
      ).toBe(1);
      fake.refunds.create
        .mockResolvedValueOnce({ status: "pending" })
        .mockResolvedValueOnce({ status: "succeeded" });
      await pay.refundRestaurantOrder(orderId, customerId);
      expect(await row()).toMatchObject({
        status: "refund_pending",
        payment_status: "paid",
      });
      expect(
        (await pay.createRestaurantPaymentIntent(input)).clientSecret,
      ).toBeNull();
      await pay.refundRestaurantOrder(orderId, customerId);
      expect(fake.refunds.create.mock.calls[0]).toEqual(
        fake.refunds.create.mock.calls[1],
      );
      expect((await row()).payment_status).toBe("refunded");
      await pay.markRestaurantOrderRefundedFromStripe(id, {
        fullyRefunded: false,
      });
      expect((await row()).payment_status).toBe("refunded");
      await pool.query(
        "update restaurant_orders set payment_status='paid',stripe_payment_intent_id=null where id=$1",
        [orderId],
      );
      expect((await pay.refundRestaurantOrder(orderId, customerId)).ok).toBe(
        false,
      );
      expect(fake.refunds.create).toHaveBeenCalledTimes(2);

      // Force a failure after the release marker is set. An incomplete return
      // must roll back both the status and the marker so a replay can succeed.
      const menuId = (await pool.query(
        "insert into restaurant_daily_menus(restaurant_id,menu_date) values ($1,'2026-12-23') returning id",
        [restaurantId],
      )).rows[0].id;
      const itemId = (await pool.query(
        "insert into restaurant_daily_menu_items(daily_menu_id,restaurant_id,name,price,available_from,available_until,available_portions,sold_count) values ($1,$2,'Test',4,'08:00','20:00',5,4) returning id",
        [menuId,restaurantId],
      )).rows[0].id;
      const failedPi = "pi_failed_" + key;
      await pool.query("update restaurant_orders set status='pending_payment',payment_status='requires_payment',stripe_payment_intent_id=$1 where id=$2", [failedPi,orderId]);
      await pool.query(
        "insert into restaurant_order_items(order_id,daily_menu_item_id,name,unit_price,quantity,line_total) values ($1,$2,'A',4,2,8),($1,$2,'B',4,1,4)",
        [orderId,itemId],
      );
      const count = async () => (await pool.query("select sold_count from restaurant_daily_menu_items where id=$1", [itemId])).rows[0].sold_count;
      const { db } = await import("@workspace/db");
      const { releaseRestaurantOrderStock } = await import("../lib/restaurantOrderStock");
      await expect(db.transaction(async tx => {
        await releaseRestaurantOrderStock(orderId, tx);
        throw new Error("simulated rollback");
      })).rejects.toThrow("simulated rollback");
      expect(await count()).toBe(4);
      expect(await row()).toMatchObject({stock_released:false,status:"pending_payment"});
      await Promise.all([pay.markRestaurantOrderPaymentFailed(failedPi), pay.markRestaurantOrderPaymentCanceled(failedPi)]);
      await pay.markRestaurantOrderPaymentExpired(failedPi);
      expect(await count()).toBe(1);
      expect(await row()).toMatchObject({stock_released:true,status:"canceled"});
      expect((await pay.createRestaurantPaymentIntent(input)).clientSecret).toBeNull();
      fake.refunds.create.mockRejectedValueOnce(Error("offline")).mockResolvedValueOnce({status:"succeeded"});
      await expect(pay.markRestaurantOrderPaidFromStripe(failedPi,1200,"USD")).rejects.toThrow("offline");
      await pay.markRestaurantOrderPaidFromStripe(failedPi,1200,"USD");
      expect(fake.refunds.create.mock.calls[2]).toEqual(fake.refunds.create.mock.calls[3]);
      expect(await count()).toBe(1);
      expect((await row()).payment_status).not.toBe("paid");
    } finally {
      await pool.query(
        "delete from restaurant_notifications where restaurant_id=$1",
        [restaurantId],
      );
      await pool.query("delete from restaurant_orders where id=$1", [orderId]);
      await pool.query("delete from restaurants where id=$1", [restaurantId]);
      await pool.query("delete from users where id=$1", [customerId]);
      await pool.end();
    }
  },
  30000,
);
