import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mails = vi.hoisted(() => [] as { to: string; text?: string }[]);
vi.mock("../lib/email", async (original) => ({
  ...(await original<typeof import("../lib/email")>()),
  sendEmail: vi.fn(async (mail: { to: string; text?: string }) => { mails.push(mail); return true; }),
}));

// A generic reserved address, so the test never uses a real one.
const reservedEmail = "owner@example.test";
vi.mock("../lib/superAdmins", () => ({
  isOwnerEmail: (email: string | null | undefined) => email?.trim().toLowerCase() === "owner@example.test",
}));

// Requires a disposable PostgreSQL database.
describe.skipIf(process.env.FLEXA_AUTH_VERIFICATION_DB_TEST !== "1")("auth verification on PostgreSQL", () => {
  const country = "Haiti";
  const password = "Local-pass-1";
  let seq = Date.now();
  let server: Server;
  let base = "";
  let dbm: typeof import("@workspace/db");
  let auth: typeof import("../lib/auth");

  beforeAll(async () => {
    dbm = await import("@workspace/db");
    auth = await import("../lib/auth");
    const { default: router } = await import("../routes/auth");
    const app = express();
    app.use(express.json());
    app.use("/api", router);
    await new Promise<void>((done) => { server = app.listen(0, "127.0.0.1", () => done()); });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });
  afterAll(() => { server?.close(); });
  beforeEach(() => { mails.length = 0; });

  const newPhone = () => `+1555${String(++seq).slice(-8)}`;
  async function user(name: string, phone: string | null = null) {
    const [row] = await dbm.db.insert(dbm.usersTable).values({
      name, email: `${name}-${++seq}@example.test`, passwordHash: auth.hashPassword(password), phone, country,
    }).returning();
    return row!;
  }
  async function post(path: string, body: unknown, userId?: number) {
    const res = await fetch(base + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(userId ? { authorization: `Bearer ${auth.generateToken(userId)}` } : {}),
      },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() as any };
  }
  const lastCode = () => mails.at(-1)?.text?.match(/\d{6}/)?.[0];

  it("signs the phone's own account in with the code from its email", async () => {
    const phone = newPhone();
    const owner = await user("owner", phone);
    expect((await post("/auth/send-otp", { phone, country })).status).toBe(200);
    expect(mails.at(-1)?.to).toBe(owner.email);
    const verified = await post("/auth/verify-otp", { phone, country, code: lastCode() });
    const login = await post("/auth/login-phone", { phoneToken: verified.body.phoneToken, eulaAccepted: true });
    expect(login.status).toBe(200);
    expect(login.body.user.id).toBe(owner.id);
  });

  it("sends a linked phone's code only to that account's email", async () => {
    const phone = newPhone();
    const owner = await user("owner", phone);
    const other = await user("other");
    await post("/auth/send-otp", { phone, country, email: other.email }, other.id);
    await post("/auth/send-otp", { phone, country, email: other.email });
    expect(mails.map((mail) => mail.to)).toEqual([owner.email, owner.email]);
  });

  it("lets a signed-in user verify a new phone", async () => {
    const phone = newPhone();
    const member = await user("member");
    await post("/auth/send-otp", { phone, country }, member.id);
    expect(mails.at(-1)?.to).toBe(member.email);
    const verified = await post("/auth/verify-otp", { phone, country, code: lastCode() });
    const changed = await post("/auth/change-country", { phoneToken: verified.body.phoneToken }, member.id);
    expect(changed.status).toBe(200);
    expect(changed.body.phone).toBe(phone);
  });

  it("rejects a code or token once the phone belongs to a different account", async () => {
    const phone = newPhone();
    const member = await user("member");
    await post("/auth/send-otp", { phone, country }, member.id);
    const verified = await post("/auth/verify-otp", { phone, country, code: lastCode() });
    await post("/auth/send-otp", { phone, country }, member.id);
    const pendingCode = lastCode();
    await user("owner", phone);
    expect((await post("/auth/login-phone", { phoneToken: verified.body.phoneToken, eulaAccepted: true })).status).toBe(401);
    expect((await post("/auth/verify-otp", { phone, country, code: pendingCode })).status).toBe(400);
  });

  it("keeps reserved emails out of signup and email change", async () => {
    const member = await user("member");
    const signup = await post("/auth/register", { name: "Member", email: reservedEmail.toUpperCase(), password, country, eulaAccepted: true });
    expect(signup.status).toBe(409);
    expect((await post("/auth/change-email", { newEmail: reservedEmail, password }, member.id)).status).toBe(409);
    expect(await dbm.db.select().from(dbm.usersTable).where(eq(dbm.usersTable.email, reservedEmail))).toHaveLength(0);
  });

  it("registers ordinary members without staff roles", async () => {
    const signup = await post("/auth/register", { name: "Member", email: `signup-${++seq}@example.test`, password, country, eulaAccepted: true });
    expect(signup.status).toBe(201);
    expect(signup.body.user).toMatchObject({ isAdmin: false, isSuperAdmin: false, role: "user" });
  });
});
