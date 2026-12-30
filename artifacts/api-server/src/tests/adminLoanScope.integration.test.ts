import { afterAll, expect, it } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { db, pool, usersTable } from "@workspace/db";
import { generateToken } from "../lib/auth";
import loans from "../routes/loans";
import translation from "../routes/translation";

const enabled = process.env.FLEXA_LOAN_SCOPE_DB_TEST === "1";
it.runIf(enabled)("restricts real authenticated loan reads and writes to assigned geography", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa") throw new Error("Disposable DB only");
  const ids: number[] = [];
  const run = randomUUID();
  const makeUser = async (label: string, extras: Partial<typeof usersTable.$inferInsert> = {}) => {
    const [user] = await db.insert(usersTable).values({
      name: "QA " + label, email: run + "-" + label + "@example.invalid",
      passwordHash: "!deleted!qa-fixture", country: "Haiti", ...extras,
    }).returning({ id: usersTable.id });
    ids.push(user.id);
    return user.id;
  };
  const noop = () => {};
  const app = express().use(express.json()).use((req, _res, next) => {
    req.log = { info: noop, warn: noop, error: noop, debug: noop }; next();
  }).use(loans).use(translation);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("No listener");
  const request = (uid: number, path: string, method = "GET", body?: object) => fetch("http://127.0.0.1:" + addr.port + path, {
    method, headers: { Authorization: "Bearer " + generateToken(uid), "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  try {
    const admin = await makeUser("city", { role: "admin", isAdmin: true, adminScopeCountry: "Haiti", adminScopeCity: "Delmas" });
    const superAdmin = await makeUser("super", { role: "superadmin", isAdmin: true, isSuperAdmin: true });
    const suspended = await makeUser("suspended", { role: "admin", isAdmin: true, isAdminSuspended: true });
    const moderator = await makeUser("moderator", { role: "moderator", isAdmin: true });
    const applicant = await makeUser("applicant");
    const makeLoan = async (country: string, city: string) => (await pool.query(
      "INSERT INTO loan_applications(user_id, amount_requested, country, city) VALUES ($1,1000,$2,$3) RETURNING id",
      [applicant, country, city],
    )).rows[0].id as number;
    const allowed = await makeLoan("Haiti", "Delmas");
    const outside = await makeLoan("Haiti", "Jacmel");
    const foreign = await makeLoan("Dominican Republic", "Santo Domingo");
    const installment = (await pool.query(
      "INSERT INTO loan_installments(loan_id,user_id,installment_number,due_date,amount_usd,status,retry_count) VALUES ($1,$2,1,NOW(),100,'failed',2) RETURNING id",
      [outside, applicant],
    )).rows[0].id;
    const list = await request(admin, "/admin/loans");
    expect(list.status).toBe(200);
    const visible = (await list.json()).applications.map((row: any) => Number(row.id));
    expect(visible).toContain(allowed);
    expect(visible).not.toContain(outside);
    expect(visible).not.toContain(foreign);
    for (const id of [outside, foreign]) {
      expect((await request(admin, "/admin/loans/" + id + "/installments")).status).toBe(404);
      expect((await request(admin, "/admin/loans/" + id, "PATCH", { status: "rejected" })).status).toBe(404);
    }
    expect((await request(admin, "/admin/loans/" + outside + "/installments/" + installment + "/retry", "POST", {})).status).toBe(404);
    expect((await pool.query("SELECT retry_count,status FROM loan_installments WHERE id=$1", [installment])).rows[0]).toEqual({ retry_count: 2, status: "failed" });
    expect((await request(admin, "/admin/loans/" + allowed + "/installments")).status).toBe(200);
    expect((await request(superAdmin, "/admin/loans/" + outside + "/installments")).status).toBe(200);
    expect((await request(admin, "/admin/loans/" + allowed, "PATCH", { status: "under_verification" })).status).toBe(200);
    expect((await pool.query("SELECT status FROM loan_applications WHERE id=$1", [allowed])).rows[0].status).toBe("under_verification");
    for (const uid of [suspended, moderator]) {
      expect((await request(uid, "/admin/translation-settings")).status).toBe(403);
      expect((await request(uid, "/admin/translation-settings", "PATCH", { enabled: false })).status).toBe(403);
    }
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    if (ids.length) {
      // Reviewer FK is not cascade-deleted; remove only our synthetic loan rows first.
      await pool.query("DELETE FROM loan_applications WHERE user_id=ANY($1::int[])", [ids]);
      await pool.query("DELETE FROM users WHERE id=ANY($1::int[])", [ids]);
    }
  }
});
afterAll(async () => { if (enabled) await pool.end(); });
