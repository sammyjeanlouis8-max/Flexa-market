import { expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import router from "../routes/restaurants";
import { canMoveReservation } from "../lib/restaurantReservationFlow";

it("only permits customer cancellation while pending", () => {
  expect(canMoveReservation("pending", "cancelled", false)).toBe(true);
  for (const from of ["confirmed", "preparing", "ready", "completed", "rejected", "cancelled"]) {
    expect(canMoveReservation(from, "cancelled", false)).toBe(false);
  }
  expect(canMoveReservation("pending", "confirmed", false)).toBe(false);
});
it("supports accepted and in-progress reservations without reopening terminal ones", () => {
  for (const pair of [
    ["pending", "confirmed"],
    ["pending", "rejected"],
    ["confirmed", "completed"],
    ["ready", "completed"],
    ["preparing", "ready"],
  ]) {
    expect(canMoveReservation(pair[0], pair[1], true)).toBe(true);
  }
  for (const from of ["completed", "rejected", "cancelled", "canceled", "unknown"]) {
    expect(canMoveReservation(from, "confirmed", true)).toBe(false);
  }
  expect(canMoveReservation("pending", "completed", true)).toBe(false);
});

it.runIf(process.env.RESTAURANT_DB_TEST === "1")(
  "cancels only the customer's pending reservation and returns it on refresh",
  async () => {
    const path = "/restaurants/me/reservations";
    async function request(id?: number, userId = 22) {
      const route = router.stack.find(
        (layer) => layer.route?.path === (id ? path + "/:reservationId" : path),
      )!.route!;
      const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
      await (route.stack.at(-1)!.handle as any)(
        {
          params: { reservationId: id },
          userId,
          user: { role: "user" },
          body: { status: "cancelled" },
        },
        res,
      );
      return { status: res.status.mock.calls[0]?.[0] ?? 200, data: res.json.mock.calls[0][0] };
    }
    await db.transaction(async (tx) => {
      for (const table of ["restaurants", "restaurant_reservations", "restaurant_notifications"]) {
        await tx.execute(
          sql`create temp table ${sql.identifier(table)} on commit drop as select * from public.${sql.identifier(table)} with no data`,
        );
      }
      await tx.execute(sql`insert into pg_temp.restaurants (id, owner_id) values (1,11)`);
      const states = ["pending", "confirmed", "preparing", "ready", "completed", "rejected", "cancelled"];
      for (const [i, status] of states.entries()) {
        await tx.execute(
          sql`insert into pg_temp.restaurant_reservations (id,restaurant_id,customer_id,status,payment_status) values (${i + 1},1,22,${status},'not_required')`,
        );
      }
      const spies = [
        vi.spyOn(db, "select").mockImplementation(tx.select.bind(tx)),
        vi.spyOn(db, "update").mockImplementation(tx.update.bind(tx)),
        vi.spyOn(db, "insert").mockImplementation(tx.insert.bind(tx)),
      ];
      try {
        expect((await request(1, 33)).status).toBe(403);
        expect((await request(1)).data.reservation.status).toBe("cancelled");
        for (let id = 1; id <= states.length; id++) expect((await request(id)).status).toBe(409);
        const refreshed = (await request()).data.reservations;
        expect(refreshed.find((r: any) => r.id === 1).status).toBe("cancelled");
        expect((await tx.execute(sql`select user_id from pg_temp.restaurant_notifications`)).rows).toEqual([
          { user_id: 11 },
        ]);
      } finally {
        spies.forEach((spy) => spy.mockRestore());
      }
    });
  },
);
