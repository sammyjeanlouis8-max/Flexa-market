import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import express from "express";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const storage = vi.hoisted(() => ({ objects: [] as string[], prefixes: [] as string[] }));
vi.mock("../lib/email", async (original) => ({
  ...(await original<typeof import("../lib/email")>()),
  sendEmail: vi.fn(async () => true),
}));
vi.mock("../lib/s3", async (original) => ({
  ...(await original<typeof import("../lib/s3")>()),
  isWasabiConfigured: () => true,
  deleteWasabiObject: vi.fn(async (key: string) => { storage.objects.push(key); }),
  deleteWasabiPrefix: vi.fn(async (prefix: string) => { storage.prefixes.push(prefix); }),
}));

function totp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = crypto.createHmac("sha1", key).update(counter).digest();
  return String((mac.readUInt32BE(mac.at(-1)! & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

// Requires a disposable PostgreSQL database.
describe.skipIf(process.env.FLEXA_AUTH_VERIFICATION_DB_TEST !== "1")("account protection on PostgreSQL", () => {
  const password = "Local-pass-1";
  let seq = Date.now();
  let server: Server;
  let base = "";
  let dbm: typeof import("@workspace/db");
  let auth: typeof import("../lib/auth");

  beforeAll(async () => {
    dbm = await import("@workspace/db");
    auth = await import("../lib/auth");
    const mw = await import("../middlewares/auth");
    const routers = await Promise.all([
      import("../routes/auth"), import("../routes/recovery"), import("../routes/users"), import("../routes/admin"),
    ]);
    const app = express();
    app.use(express.json());
    app.get("/api/probe/inline", mw.requireAuth, (req, res) => { res.json({ role: mw.getRole(req.user) }); });
    app.get("/api/probe/finance", mw.requireFinanceAdmin, (_req, res) => { res.json({ ok: true }); });
    for (const { default: router } of routers) app.use("/api", router);
    await new Promise<void>((done) => { server = app.listen(0, "127.0.0.1", () => done()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => { server?.close(); });

  async function user(values: Record<string, unknown> = {}) {
    const [row] = await dbm.db.insert(dbm.usersTable).values({
      name: "Member", email: `member-${++seq}@example.test`, passwordHash: auth.hashPassword(password), country: "Haiti", ...values,
    } as typeof dbm.usersTable.$inferInsert).returning();
    return row!;
  }
  async function call(method: string, path: string, token?: string, body?: unknown) {
    const res = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() as any };
  }
  const rows = async (query: ReturnType<typeof sql>) => (await dbm.db.execute(query)).rows as any[];

  describe("admin two-step verification", () => {
    it("withholds the admin role until the session passes a check", async () => {
      const admin = await user({ role: "admin", isAdmin: true });
      const token = auth.generateToken(admin.id);
      expect(await call("GET", "/probe/finance", token)).toMatchObject({ status: 403, body: { code: "admin_mfa_required" } });
      expect((await call("GET", "/probe/inline", token)).body.role).toBe("user");
      expect((await call("GET", "/auth/me", token)).body).toMatchObject({ isAdmin: true, role: "admin" });
      expect((await call("GET", "/admin/mfa/status", token)).body).toMatchObject({ enabled: false, required: true, verified: false });

      const { body: enrolled } = await call("POST", "/admin/mfa/enroll", token, {});
      expect((await call("POST", "/admin/mfa/confirm", token, { code: "abc" })).status).toBe(400);
      const { body: confirmed } = await call("POST", "/admin/mfa/confirm", token, { code: totp(enrolled.secret) });
      expect((await call("GET", "/probe/finance", confirmed.token)).status).toBe(200);
      expect((await call("GET", "/probe/inline", confirmed.token)).body.role).toBe("admin");

      // A new sign-in starts unverified; refreshing keeps the check's original time.
      expect((await call("GET", "/probe/finance", auth.generateToken(admin.id))).status).toBe(403);
      const refreshed = await call("POST", "/auth/refresh", confirmed.token);
      expect(auth.verifyToken(refreshed.body.token)?.mfaAt).toBe(auth.verifyToken(confirmed.token)?.mfaAt);

      const verified = await call("POST", "/admin/mfa/verify", token, { code: totp(enrolled.secret) });
      expect((await call("GET", "/probe/finance", verified.body.token)).status).toBe(200);
      const recovery = { code: confirmed.recoveryCodes[0] };
      expect((await call("POST", "/admin/mfa/verify", token, recovery)).status).toBe(200);
      expect((await call("POST", "/admin/mfa/verify", token, recovery)).status).toBe(403);
      // Enrollment cannot be replaced from an unverified session.
      expect((await call("POST", "/admin/mfa/enroll", token, {})).status).toBe(409);
    });

    it("expires the check and limits wrong codes", async () => {
      const admin = await user({ role: "superadmin", isAdmin: true, isSuperAdmin: true });
      const stale = Math.floor(Date.now() / 1000) - auth.ADMIN_MFA_SESSION_SECONDS - 1;
      expect((await call("GET", "/probe/finance", auth.generateToken(admin.id, stale))).status).toBe(403);
      const token = auth.generateToken(admin.id);
      const { body } = await call("POST", "/admin/mfa/enroll", token, {});
      await call("POST", "/admin/mfa/confirm", token, { code: totp(body.secret) });
      const statuses = [];
      for (let i = 0; i < 6; i++) statuses.push((await call("POST", "/admin/mfa/verify", token, { code: "abcdef" })).status);
      expect(statuses).toEqual([403, 403, 403, 403, 403, 429]);
    });

    it("leaves moderators and members unchanged", async () => {
      const moderator = await user({ role: "moderator" });
      const member = await user();
      expect((await call("GET", "/probe/inline", auth.generateToken(moderator.id))).body.role).toBe("moderator");
      expect((await call("GET", "/admin/mfa/status", auth.generateToken(member.id))).status).toBe(403);
      const denied = await call("GET", "/probe/finance", auth.generateToken(member.id));
      expect(denied.status).toBe(403);
      expect(denied.body.code).toBeUndefined();
    });
  });

  describe("security questions", () => {
    async function withQuestions(values: Record<string, unknown> = {}) {
      const account = await user(values);
      for (const questionKey of ["birth_city", "first_pet_name"]) {
        await dbm.db.insert(dbm.securityQuestionsTable).values({ userId: account.id, questionKey, answerHash: await bcrypt.hash("right", 4) });
      }
      return account;
    }
    const answers = (answer: string) => ["birth_city", "first_pet_name"].map((key) => ({ key, answer }));
    async function start(email: string) {
      const { body } = await call("POST", "/recovery/start", undefined, { identifier: email });
      const questions = await call("POST", "/recovery/get-questions", undefined, { sessionToken: body.sessionToken });
      return { sessionToken: body.sessionToken as string, questions };
    }
    const answer = (sessionToken: string, value: string) =>
      call("POST", "/recovery/verify-security", undefined, { sessionToken, answers: answers(value) });

    it("locks the account across sessions, even for parallel guesses", async () => {
      const account = await withQuestions();
      const first = await start(account.email);
      const second = await start(account.email);
      const guesses = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => answer((n % 2 ? first : second).sessionToken, "wrong")));
      expect(guesses.filter((g) => g.status === 400)).toHaveLength(2);
      expect(guesses.filter((g) => g.status === 429)).toHaveLength(4);
      expect((await answer(first.sessionToken, "right")).status).toBe(429);
      expect((await start(account.email)).questions.status).toBe(429);
    });

    it("accepts correct answers and clears earlier mistakes", async () => {
      const account = await withQuestions();
      const { sessionToken } = await start(account.email);
      expect((await answer(sessionToken, "wrong")).body.remaining).toBe(2);
      expect((await answer(sessionToken, "right")).status).toBe(200);
      expect((await call("POST", "/recovery/reset-password", undefined, { sessionToken, password: "Another-pass-1" })).status).toBe(200);
      expect((await start(account.email)).questions.status).toBe(200);
    });

    it("is not available to staff accounts", async () => {
      const admin = await withQuestions({ role: "admin", isAdmin: true });
      expect((await start(admin.email)).questions).toMatchObject({ status: 400, body: { noQuestions: true } });
    });
  });

  it("erases identity records and files with the account, and keeps an active loan's document", async () => {
    const account = await user({ phone: `+1556${String(++seq).slice(-8)}` });
    const other = await user();
    for (const id of [account.id, other.id]) {
      await dbm.db.insert(dbm.sellerIdentityProfilesTable).values({
        userId: id, legalFullName: "Test Person", dateOfBirth: "1990-01-01", phone: "1", email: "person@example.test",
        countryOfResidence: "Haiti", countryCode: "HT", tradeName: "Shop", businessAddress: "Street", idDocumentType: "passport",
        idDocumentKey: `seller-idv/${id}/id.jpg`,
      });
      await dbm.db.execute(sql`INSERT INTO employer_verifications (user_id, full_name, phone, address, id_front) VALUES (${id}, 'Test Person', '1', 'Street', 'front')`);
      await dbm.db.execute(sql`INSERT INTO driver_applications (user_id, first_name, last_name, date_of_birth, address, city, country, whatsapp_number, call_phone, photo_national_id)
        VALUES (${id}, 'Test', 'Person', '1990-01-01', 'Street', 'City', 'Haiti', '1', '1', 'national')`);
      await dbm.db.execute(sql`INSERT INTO agent_applications (user_id, full_name, address, country, city, phone, whatsapp_number, gov_id_front)
        VALUES (${id}, 'Test Person', 'Street', 'Haiti', 'City', '1', '1', 'gov')`);
    }
    await dbm.db.execute(sql`UPDATE users SET kyc_status = 'approved', kyc_document_url = '/api/storage/wasabi-image?key=kyc%2Fdoc.jpg',
      kyc_selfie_url = '/api/storage/wasabi-image?key=uploads%2Fnot-kyc.jpg' WHERE id = ${account.id}`);
    for (const status of ["active", "completed"]) {
      await dbm.db.execute(sql`INSERT INTO loan_applications (user_id, amount_requested, term_months, status, identity_doc) VALUES (${account.id}, 100, 3, ${status}, 'loan-id')`);
    }

    expect((await call("DELETE", "/users/me", auth.generateToken(account.id), { password })).status).toBe(200);

    const [kyc] = await rows(sql`SELECT kyc_status, kyc_document_url, kyc_selfie_url FROM users WHERE id = ${account.id}`);
    expect(kyc).toEqual({ kyc_status: "not_submitted", kyc_document_url: null, kyc_selfie_url: null });
    for (const [id, expected] of [[account.id, 0], [other.id, 1]] as const) {
      expect(await rows(sql`SELECT 1 FROM seller_identity_profiles WHERE user_id = ${id}`)).toHaveLength(expected);
      expect(await rows(sql`SELECT 1 FROM employer_verifications WHERE user_id = ${id}`)).toHaveLength(expected);
      expect(await rows(sql`SELECT 1 FROM driver_applications WHERE user_id = ${id} AND photo_national_id IS NOT NULL`)).toHaveLength(expected);
      expect(await rows(sql`SELECT 1 FROM agent_applications WHERE user_id = ${id} AND gov_id_front IS NOT NULL`)).toHaveLength(expected);
    }
    expect(await rows(sql`SELECT status, identity_doc FROM loan_applications WHERE user_id = ${account.id} ORDER BY status`))
      .toEqual([{ status: "active", identity_doc: "loan-id" }, { status: "completed", identity_doc: null }]);
    expect(storage.objects).toEqual(["kyc/doc.jpg"]);
    expect(storage.prefixes.sort()).toEqual(["beauty-idv", "driver-docs", "restaurant-idv", "seller-idv", "services-idv"].map((f) => `${f}/${account.id}/`));
  });
});
