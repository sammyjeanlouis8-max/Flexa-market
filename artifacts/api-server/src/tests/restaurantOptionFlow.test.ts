import { expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import router from "../routes/restaurants";

const optionsPath = "/restaurants/:id/option-groups/:groupId/options";
const groupsPath = "/restaurants/:id/dish-models/:dishId/options";

async function request(path: string, body: object, owner = 11, groupId = 5) {
  const stack = router.stack.find(layer => layer.route?.path === path)!.route!.stack;
  const res = { set: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis(), json: vi.fn() };
  await (stack.at(-1)!.handle as any)({
    body, params: {id: 2, dishId: 4, groupId, optionId: 8}, userId: owner,
  }, res);
  return {status: res.status.mock.calls[0]?.[0] ?? 200, data: res.json.mock.calls[0][0]};
}

it("rejects an ambiguous option status before changing availability", async () => {
  expect((await request(optionsPath + "/:optionId", {soldOut:"false"})).status).toBe(400);
});

it.runIf(process.env.RESTAURANT_DB_TEST === "1")("scopes options, prices and sold-out flags to the owner and dish", async () => {
  await db.transaction(async tx => {
    // Transaction-local tables have no foreign keys or production data.
    for (const name of ["restaurants","restaurant_dish_models","restaurant_dish_option_groups","restaurant_dish_options"]) {
      await tx.execute(sql`CREATE TEMP TABLE ${sql.identifier(name)} ON COMMIT DROP AS SELECT * FROM public.${sql.identifier(name)} WITH NO DATA`);
    }
    await tx.execute(sql`INSERT INTO pg_temp.restaurants(id,owner_id) VALUES (2,11),(3,12)`);
    await tx.execute(sql`INSERT INTO pg_temp.restaurant_dish_models(id,restaurant_id,currency,is_deleted) VALUES (4,2,'HTG',false)`);
    await tx.execute(sql`INSERT INTO pg_temp.restaurant_dish_option_groups(id,dish_model_id,restaurant_id,name) VALUES (5,4,2,'Sides'),(6,4,2,'Extras'),(7,9,3,'Other')`);
    await tx.execute(sql`ALTER TABLE pg_temp.restaurant_dish_options ALTER COLUMN is_deleted SET DEFAULT false`);
    await tx.execute(sql`INSERT INTO pg_temp.restaurant_dish_options(id,group_id,name,sold_out) VALUES (8,5,'Rice',false),(9,7,'Other',false)`);
    const select = vi.spyOn(db,"select").mockImplementation(tx.select.bind(tx));
    const execute = vi.spyOn(db,"execute").mockImplementation(tx.execute.bind(tx));
    try {
      const patch = optionsPath + "/:optionId";
      expect((await request(patch,{soldOut:true},12)).status).toBe(404);
      expect((await request(patch,{soldOut:true},11,7)).status).toBe(404);
      expect((await request(patch,{soldOut:true})).status).toBe(200);
      expect((await request(optionsPath,{name:"Avocado",priceDelta:-2})).status).toBe(400);
      expect((await request(optionsPath,{name:"Avocado",priceDelta:25.5},11,6)).status).toBe(201);
      const {data} = await request(groupsPath,{});
      expect(data.groups).toHaveLength(2);
      expect(data.groups[0].options[0]).toMatchObject({name:"Rice",soldOut:true});
      expect(data.groups[1].options[0]).toMatchObject({name:"Avocado",priceDeltaMinor:2550});
      expect((await request(patch,{soldOut:false})).status).toBe(200);
      expect((await request(groupsPath,{})).data.groups[0].options[0].soldOut).toBe(false);
    } finally {
      select.mockRestore();
      execute.mockRestore();
    }
  });
});
