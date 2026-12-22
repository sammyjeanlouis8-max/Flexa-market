import { it, expect, vi } from "vitest";
import express from "express";
import { randomUUID } from "node:crypto";
import { once } from "node:events";

// These catalog and checkout tests never contact a payment provider.
vi.mock("../lib/stripeClient", () => ({getStripeClient: async () => {
  throw new Error("Payment provider disabled for this test");
}}));

// Opt in only on a disposable local PostgreSQL database with the repository schema applied.
it.skipIf(!process.env.RESTAURANT_TEST_DB)(
  "keeps approved dishes across service and session changes",
  async () => {
    const url = new URL(process.env.RESTAURANT_TEST_DB!);
    if (
      !["localhost", "127.0.0.1"].includes(url.hostname) ||
      url.pathname !== "/restaurant_test"
    )
      throw Error("Expected local restaurant_test");
    process.env.DATABASE_URL = url.toString();
    process.env.SESSION_SECRET = randomUUID();
    const { pool } = await import("@workspace/db");
    const { generateToken } = await import("../lib/auth");
    const { default: router } = await import("../routes/restaurants");
    const server = express()
      .use(express.json())
      .use(router)
      .listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing port");
    const accounts = await pool.query(
      "insert into users(name,email,password_hash,country,subscription_plan) values ('Owner',$1,'test','Haiti','premium'),('Other',$2,'test','Haiti','basic'),('Second',$3,'test','Haiti','basic') returning id",
      Array.from({length:3}, () => randomUUID() + "@example.invalid"),
    );
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-12-21T17:00:00Z"));
    const [owner, other, second] = accounts.rows.map((r) => generateToken(r.id));
    const id = (
      await pool.query(
        "insert into restaurants(owner_id,name,country,city,status) values ($1,'Test kitchen','Haiti','Test city','published') returning id",
        [accounts.rows[0].id],
      )
    ).rows[0].id;
    const base = "http://127.0.0.1:" + address.port + "/restaurants/" + id;
    async function request(
      path: string,
      token = "",
      method = "GET",
      body?: object,
      status = 200,
    ) {
      const response = await fetch(base + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify(body),
      });
      const json = await response.json();
      expect(response.status, JSON.stringify(json)).toBe(status);
      return json;
    }
    const profile = "/daily-menu?catalog=1&country=HT";
    try {
      await request(profile, "", "GET", undefined, 200);
      for (const invalid of ["0", "invalid"]) {
        const denied = await fetch(base.replace(/\d+$/, invalid) + "/dish-models", {
          headers: { Authorization: "Bearer " + owner },
        });
        expect(denied.status).toBe(404);
      }
      await request("", "", "GET", undefined, 400);
      await request("?country=CA", "", "GET", undefined, 404);
      await request("/daily-menu", "", "GET", undefined, 400);
      await request("/daily-menu?country=CA", "", "GET", undefined, 404);
      const photos = [
        "https://example.invalid/first.jpg",
        "https://example.invalid/second.jpg",
      ];
      const create = {
        name: "Test dish",
        price: 123,
        currency: "HTG",
        photos,
        description: "Original",
        ingredients: "Test",
      };
      await request(
        "/dish-models",
        owner,
        "POST",
        { ...create, photos: ["file:///invalid"] },
        400,
      );
      const { dish } = await request(
        "/dish-models",
        owner,
        "POST",
        create,
        201,
      );
      const path = "/dish-models/" + dish.id;
      const options = path + "/options";
      await request(options, owner);
      await request(options + "?country=HT", "", "GET", undefined, 404);
      await request(path, other, "PATCH", { delete: true }, 404);
      await request(path, "", "PATCH", { delete: true }, 401);
      expect((await request(profile)).items).toEqual([]);
      await request(path, owner, "PATCH", {
        description: "Updated",
        photos: [...photos].reverse(),
      });
      await pool.query(
        "update restaurant_dish_models set review_status='approved' where id=$1",
        [dish.id],
      );
      await request(options, "", "GET", undefined, 400);
      await request(options + "?country=CA", "", "GET", undefined, 404);
      await request(options + "?country=CA", other, "GET", undefined, 403);
      expect((await request(options + "?country=HT")).groups).toEqual([]);
      await pool.query(
        "insert into restaurant_opening_hours(restaurant_id,weekday,is_closed,open_time,close_time) select $1,n,false,'00:00','23:59' from generate_series(0,6) n",
        [id],
      );
      const reads = await Promise.all(
        Array.from({ length: 5 }, () => request(profile)),
      );
      for (const result of reads) expect(result.items).toHaveLength(1);
      const [item] = reads[0].items;
      expect(item.id).toBeGreaterThan(0);
      const legacy = "/daily-menu?country=HT";
      const oldClient = await request(legacy);
      expect(oldClient.menuDate).toBe(reads[0].menuDate);
      expect(oldClient.items).toMatchObject([
        { id: item.id, dailyMenuId: item.dailyMenuId, dishModelId: dish.id },
      ]);
      const itemRoute = "/daily-menu/items/" + item.id;
      await request(itemRoute, other, "PATCH", { paused: true }, 404);
      await request(itemRoute, owner, "PATCH", { paused: true });
      expect((await request(profile)).items).toMatchObject([
        {
          id: item.id,
          paused: true,
          orderableNow: false,
          acceptsReservations: false,
        },
      ]);
      await request(itemRoute, owner, "PATCH", { paused: false });
      expect(item.photos).toEqual([...photos].reverse());
      expect(item.description).toBe("Updated");
      expect(
        (
          await pool.query(
            "select id from restaurant_daily_menu_items where restaurant_id=$1",
            [id],
          )
        ).rowCount,
      ).toBe(1);
      // Editing a published template after today's menu already exists must
      // refresh inherited data without erasing an explicit daily override.
      await request(path,owner,"PATCH",{description:"New menu", photos});
      expect((await request(profile)).items[0]).toMatchObject({id:item.id,description:"New menu",photos});
      await request(itemRoute,owner,"PATCH",{description:"Daily special",photos:[photos[1]]});
      await request(path,owner,"PATCH",{description:"Another change",photos:[photos[0]]});
      expect((await request(profile)).items[0]).toMatchObject({description:"Daily special",photos:[photos[1]]});

      // A stale checkout must roll back every hold before it reaches Stripe.
      await pool.query("update restaurant_daily_menu_items set available_from='00:00',available_until='23:59',available_portions=3 where id=$1",[item.id]);
      const line = {dailyMenuItemId:item.id,quantity:1};
      for (const items of [[null],[{...line,quantity:0}],[{...line,quantity:1.5}],[{...line,quantity:21}],Array(31).fill(line)]) {
        expect((await request("/orders",other,"POST",{items},400)).code).toBe("INVALID_CART");
      }
      const priceChange = await request("/orders",other,"POST",{
        fulfillment:"pickup",items:[line],expectedCurrency:"HTG",expectedTotal:1,
      },409);
      expect(priceChange.code).toBe("PRICE_CHANGED");
      expect((await pool.query("select sold_count from restaurant_daily_menu_items where id=$1",[item.id])).rows[0].sold_count).toBe(0);
      expect((await pool.query("select id from restaurant_orders where restaurant_id=$1",[id])).rowCount).toBe(0);

      // A reservation must use the selected daily row. Retries for the same
      // customer and serving must not create another request or notification.
      const serving = (await pool.query(
        "insert into restaurant_daily_menus(restaurant_id,menu_date) values ($1,($2::date+3)::text) returning id,menu_date",
        [id, reads[0].menuDate],
      )).rows[0];
      const futureId = (await pool.query(
        "insert into restaurant_daily_menu_items(daily_menu_id,restaurant_id,dish_model_id,name,price,available_from,available_until) values ($1,$2,$3,$4,$5,'08:00','20:00') returning id",
        [serving.id,id,dish.id,create.name,create.price],
      )).rows[0].id;
      const reservation = {dailyMenuItemId: futureId, reservationDate: serving.menu_date, reservationTime:"08:00", quantity:2};
      await request("/reservations", other, "POST", {...reservation, reservationDate: reads[0].menuDate}, 409);
      await request("/reservations", other, "POST", {...reservation, reservationTime:"20:01"}, 409);
      await request("/reservations", other, "POST", {...reservation, quantity:21}, 400);
      await request("/reservations", other, "POST", {...reservation, fulfillment:"delivery"}, 409);
      await request("/reservations",owner,"POST",reservation,400);
      await pool.query("update restaurant_daily_menu_items set available_portions=2 where id=$1",[futureId]);
      const attempts = await Promise.all([1,2].map(() => fetch(base+"/reservations",{
        method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+other},
        body:JSON.stringify(reservation),
      })));
      expect(attempts.map(r=>r.status).sort()).toEqual([200,201]);
      const saved = await Promise.all(attempts.map(async r=>(await r.json()).reservation));
      expect(saved[0]).toMatchObject(reservation);
      expect(saved[1].id).toBe(saved[0].id);
      await request("/reservations",second,"POST",reservation,409);
      async function transition(reservationId: number, token: string, status: string, expected=200) {
        const response = await fetch(base.replace(/\d+$/, "me/reservations/" + reservationId), {
          method:"PATCH",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
          body:JSON.stringify({status}),
        });
        expect(response.status).toBe(expected);
      }
      await transition(saved[0].id,other,"cancelled");
      const race = await Promise.all([other,second].map(token=>fetch(base+"/reservations",{
        method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
        body:JSON.stringify(reservation),
      })));
      expect(race.map(r=>r.status).sort()).toEqual([201,409]);
      const winner = (await race.find(r=>r.status===201)!.json()).reservation;
      await request("/daily-menu/items/"+futureId,owner,"PATCH",{availablePortions:1},409);
      await request("/daily-menu/items/"+futureId,owner,"PATCH",{delete:true},409);
      await transition(winner.id,owner,"confirmed");
      // Simulate a second pending request left by the old API. A previously
      // overbooked queue must not turn into two confirmed meals.
      const legacyId = (await pool.query(
        "insert into restaurant_reservations(restaurant_id,customer_id,daily_menu_item_id,dish_name,quantity,reservation_date,reservation_time) values($1,$2,$3,$4,1,$5,'08:00') returning id",
        [id,accounts.rows[1].id,futureId,create.name,serving.menu_date],
      )).rows[0].id;
      await transition(legacyId,owner,"confirmed",409);
      await transition(legacyId,owner,"rejected");
      await request("/reservations",other,"POST",{...reservation,quantity:1},409);
      await transition(winner.id,owner,"cancelled");
      const afterCancel = await request("/reservations",other,"POST",{...reservation,notes:"No salt"},201);
      expect(afterCancel.reservation.specialInstructions).toContain("No salt");
      await transition(afterCancel.reservation.id,owner,"rejected");
      await request("/reservations",second,"POST",{...reservation,optionIds:[9999999]},409);
      await pool.query("insert into restaurant_delivery_settings(restaurant_id,fulfillment,delivery_available,owner_managed_delivery) values ($1,'both',true,true) on conflict (restaurant_id) do update set fulfillment='both',delivery_available=true,owner_managed_delivery=true",[id]);
      await request("/reservations",second,"POST",{...reservation,fulfillment:"delivery"},400);
      const groupId = (await pool.query("insert into restaurant_dish_option_groups(dish_model_id,restaurant_id,name) values ($1,$2,'Side') returning id",[dish.id,id])).rows[0].id;
      const choices = (await pool.query("insert into restaurant_dish_options(group_id,name) values ($1,'Rice'),($1,'Fries') returning id",[groupId])).rows;
      const delivered = await request("/reservations",second,"POST",{...reservation,
        fulfillment:"delivery", deliveryAddress:"Delmas 33", quantity:1, optionIds:[choices[0].id], notes:"No salt",specialInstructions:"Call first"},201);
      for (const text of ["Delmas 33","No salt","Call first","Rice"])
        expect(delivered.reservation.specialInstructions).toContain(text);
      const alternate = await request("/reservations",second,"POST",{...reservation,fulfillment:"delivery",
        deliveryAddress:"Delmas 33",quantity:1,optionIds:[choices[1].id],notes:"No salt",specialInstructions:"Call first"},201);
      expect(alternate.reservation.id).not.toBe(delivered.reservation.id);
      expect(alternate.reservation.specialInstructions).toContain("Fries");
      await pool.query(
        "update restaurants set temporarily_closed=true where id=$1",
        [id],
      );
      expect((await request(profile, other)).items[0].orderableNow).toBe(false);
      await pool.query(
        "update restaurants set temporarily_closed=false where id=$1",
        [id],
      );
      await pool.query(
        "update restaurant_daily_menu_items set sold_out=true where id=$1",
        [item.id],
      );
      expect((await request(profile)).items[0].soldOut).toBe(true);
      await request("/daily-menu/items/" + item.id, owner, "PATCH", {
        delete: true,
      });
      expect((await request("/daily-menu", owner)).items).toEqual([]);
      // Existing clients never receive synthetic catalog IDs.
      expect((await request(legacy)).items).toEqual([]);
      for (const session of [owner, "", other, ""]) {
        expect((await request(profile, session)).items).toMatchObject([
          { catalogOnly: true, orderableNow: false, price: 123 },
        ]);
      }
      expect((await request(profile + "&date=2020-02-01")).items).toEqual([]);
      await request(path, owner, "PATCH", { defaultAvailable: false });
      expect((await request(profile)).items).toEqual([]);
      await request(path, owner, "PATCH", { defaultAvailable: true });
      expect((await request(profile)).items).toEqual([]);
      await pool.query(
        "update restaurant_dish_models set review_status='approved' where id=$1",
        [dish.id],
      );
      expect((await request(profile)).items).toHaveLength(1);
      await request(path, owner, "PATCH", { delete: true });
      await request(options, owner, "GET", undefined, 404);
      await request(options + "?country=HT", "", "GET", undefined, 404);
      expect((await request(profile)).items).toEqual([]);
    } finally {
      vi.useRealTimers();
      server.close();
      await pool.query("delete from restaurant_reservations where restaurant_id=$1", [id]);
      await pool.query("delete from restaurants where id=$1", [id]);
      await pool.query("delete from users where id=any($1)", [
        accounts.rows.map((r) => r.id),
      ]);
      await pool.end();
    }
  },
  30000,
);
