import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const sql = (file) => readFileSync(new URL(file, import.meta.url), "utf8");
await db.exec(`create table users(
  id int primary key,
  role text,
  is_admin boolean default false,
  is_super_admin boolean default false,
  subscription_plan text,
  subscription_expires_at timestamptz
);
create table listings(
  id serial primary key,
  seller_id int,
  status text default 'available',
  moderation_status text default 'approved',
  lifecycle_status text default 'published',
  created_at timestamp default now()
);
insert into users values(1,'user',false,false,'basic',null)`);
await db.exec(sql("enable.sql"));
await db.exec(sql("enable.sql"));
const count = async () =>
  Number(
    (await db.query("select count(*) n from listings where status='available'"))
      .rows[0].n,
  );
const add = (n) =>
  db.exec(
    "insert into listings(seller_id) select 1 from generate_series(1," +
      n +
      ")",
  );
for (const [plan, max] of [
  ["basic", 3],
  ["web_basic", 15],
  ["web_business", 3],
  ["web_professional", 100],
  ["basic", 3],
]) {
  await db.query(
    "update users set subscription_plan=$1,subscription_expires_at=now()+interval '1 month'",
    [plan],
  );
  const n = await count();
  if (n < max) await add(max - n);
  assert.equal(await count(), max);
  await assert.rejects(add(1), /MARKET_LIMIT/);
  console.log(plan, max, "OK");
}
await db.exec(
  "insert into listings(seller_id,moderation_status) values(1,'pending')",
);
await assert.rejects(
  db.exec(
    "update listings set moderation_status='approved' where moderation_status='pending'",
  ),
  /MARKET_LIMIT/,
);
await db.exec(
  "update listings set status='sold' where id=1; update listings set moderation_status='approved' where moderation_status='pending'",
);
assert.equal(await count(), 3);
await db.exec(sql("disable.sql"));
await add(1);
await db.close();
console.log("approval, sold, rollback OK");
