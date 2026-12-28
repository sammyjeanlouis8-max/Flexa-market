import { expect, it } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import listings from "../routes/listings";

it.runIf(process.env.FLEXA_HOME_DB_TEST === "1")("returns 7/2/1 on consecutive authenticated Home pages and filters foreign, pending and sold-out items", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  expect([url.hostname, url.pathname]).toEqual(["127.0.0.1", "/flexa_vitest"]);
  const server = express().use(listings).listen(0, "127.0.0.1");
  await once(server, "listening");
  const slug = "home-" + randomUUID();
  const users: number[] = [];
  try {
    for (let i = 0; i < 2; i++) {
      const r = await pool.query("INSERT INTO users(name,email,password_hash,country) VALUES('Marie',$1,'unused','Haiti') RETURNING id", [randomUUID() + "@example.invalid"]);
      users.push(r.rows[0].id);
    }
    const [buyer, seller] = users;
    const category = (await pool.query("INSERT INTO categories(name,slug) VALUES('Atelier',$1) RETURNING id", [slug])).rows[0].id;
    await pool.query("INSERT INTO search_history(user_id,query) VALUES($1,'ceramique')", [buyer]);
    for (const [title, days, views, country, stock, moderation] of [
      ["ceramique", 30, 1, "Haiti", 5, "approved"],
      ["carafe", 20, 900, "Haiti", 5, "approved"],
      ["lampe", 1, 2, "Haiti", 5, "approved"],
      ["hors-zone", 0, 1000, "Canada", 5, "approved"],
      ["epuise", 0, 1100, "Haiti", 0, "approved"],
      ["attente", 0, 1200, "Haiti", 5, "pending"],
    ]) {
      await pool.query(`INSERT INTO listings(title,description,price,category_id,location,country,seller_id,images,created_at,view_count,stock_quantity,moderation_status,status,lifecycle_status)
        SELECT $1::text || ' ' || n, 'Maison', 12, $2, 'Centre', $3, $4, ARRAY['https://example.invalid/item.jpg'],
          now() - $5::int * interval '1 day', $6, $7, $8, 'available', 'published' FROM generate_series(1,20) n`,
        [title, category, country, seller, days, views, stock, moderation]);
    }
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("No local listener");
    const endpoint = `http://127.0.0.1:${addr.port}/listings/personalized?country=HT&limit=10&category=${slug}`;
    expect((await fetch(endpoint)).status).toBe(401);
    let cursor = "";
    const ids = new Set<number>();
    for (let page = 0; page < 2; page++) {
      const response = await fetch(endpoint + "&cursor=" + encodeURIComponent(cursor), {
        headers: { Authorization: "Bearer " + generateToken(buyer) },
      });
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.degraded).toBe(false);
      expect(body.listings).toHaveLength(10);
      const labels = body.listings.map((item: {title: string, id: number}) => {
        expect(ids.has(item.id)).toBe(false);
        ids.add(item.id);
        return item.title.split(" ")[0];
      });
      expect(["ceramique", "carafe", "lampe"].map(t => labels.filter((x: string) => x === t).length)).toEqual([7, 2, 1]);
      cursor = body.pagination.nextCursor;
      expect(cursor).toBeTruthy();
    }
  } finally {
    server.close();
    await pool.query("DELETE FROM listings WHERE category_id IN (SELECT id FROM categories WHERE slug=$1)", [slug]);
    await pool.query("DELETE FROM categories WHERE slug=$1", [slug]);
    await pool.query("DELETE FROM users WHERE id=ANY($1::int[])", [users]);
  }
}, 30000);
