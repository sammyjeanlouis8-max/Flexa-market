import { expect, it } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { hashPassword } from "../lib/auth";
import auth from "../routes/auth";

it.runIf(process.env.FLEXA_HOME_DB_TEST === "1")("local login and account change keep profiles and languages separate", async () => {
  const url = new URL(process.env.DATABASE_URL!);
  expect([url.hostname, url.pathname]).toEqual(["127.0.0.1", "/flexa_vitest"]);
  const server = express().use(express.json()).use(auth).listen(0, "127.0.0.1");
  await once(server, "listening");
  const ids: number[] = [];
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("No local listener");
    const base = "http://127.0.0.1:" + addr.port + "/auth";
    const me = (token?: string) => fetch(base + "/me", {
      headers: token ? { Authorization: "Bearer " + token } : {},
    });
    for (const [country, language] of [["Haiti", "ht"], ["Canada", "fr"]]) {
      const email = randomUUID() + "@example.invalid";
      const password = randomUUID();
      const row = await pool.query(
        "INSERT INTO users(name,email,password_hash,country,preferred_language) VALUES('Marie',$1,$2,$3,$4) RETURNING id",
        [email, hashPassword(password), country, language],
      );
      const id = row.rows[0].id;
      ids.push(id);
      expect((await me()).status).toBe(401);
      const login = await fetch(base + "/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, eulaAccepted: true }),
      });
      expect(login.status).toBe(200);
      const { token } = await login.json();
      const response = await me(token);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id, country, preferredLanguage: language });
      const logout = await fetch(base + "/logout", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
      });
      expect(logout.status).toBe(200);
      // The native client clears local storage. This checks anonymous access
      // after dropping the token, not server-side JWT revocation.
      expect((await me()).status).toBe(401);
    }
    expect(new Set(ids).size).toBe(2);
  } finally {
    server.close();
    await pool.query("DELETE FROM users WHERE id=ANY($1::int[])", [ids]);
  }
}, 30000);
