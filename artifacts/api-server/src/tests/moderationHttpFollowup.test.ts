import { expect, it, vi } from "vitest";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import express from "express";
import { pool } from "@workspace/db";
import { hashPassword, generateToken } from "../lib/auth";
import admin from "../routes/admin";
import auth from "../routes/auth";

vi.mock("../lib/email", async importOriginal => ({
  ...(await importOriginal<typeof import("../lib/email")>()),
  sendEmail: vi.fn(async () => true),
  sendEmailBatch: vi.fn(async () => 0)
}));
vi.mock("../lib/fraudEngine", async importOriginal => ({
  ...(await importOriginal<typeof import("../lib/fraudEngine")>()),
  assessLogin: vi.fn(async () => undefined)
}));

it.runIf(process.env.FLEXA_QA_MODERATION_HTTP === "1")(
  "FM-179 API portion: actual admin block/unblock and old/fresh session over loopback HTTP/PostgreSQL",
  async () => {
    const dbURL = new URL(process.env.DATABASE_URL!);
    expect([dbURL.hostname, dbURL.pathname]).toEqual(["127.0.0.1", "/flexa_vitest"]);
    // All outward fetches fail closed. Only the ephemeral HTTP listener is reachable.
    const originalFetch = globalThis.fetch;
    const server = express().use(express.json()).use(admin, auth).listen(0, "127.0.0.1");
    await once(server,"listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("Missing local listener");
    const base = "http://127.0.0.1:" + addr.port;
    vi.stubGlobal("fetch", (url: string | URL | Request, options?: RequestInit) => {
      const actual = new URL(typeof url === "string" || url instanceof URL ? url : url.url);
      if (actual.origin !== base) throw new Error("Outbound network forbidden in QA");
      return originalFetch(url,options);
    });
    const emails = [randomUUID()+"@example.invalid",randomUUID()+"@example.invalid"];
    const pw = randomUUID();
    const hash = hashPassword(pw);
    const create = async (email:string, role:string) => (await pool.query(
      "INSERT INTO users(name,email,password_hash,country,role,is_admin,is_super_admin) VALUES('QA',$1,$2,'Haiti',$3,$4,$5) RETURNING id",
      [email,hash,role,role==="superadmin",role==="superadmin"]
    )).rows[0].id as number;
    try {
      const adminId=await create(emails[0],"superadmin");
      const buyer=await create(emails[1],"user");
      const adminToken=generateToken(adminId);
      const old=generateToken(buyer);
      const getMe=(token:string)=>fetch(base+"/auth/me",{headers:{Authorization:"Bearer "+token}});
      const moderation=(action:string,token:string)=>fetch(base+"/admin/users/"+buyer+"/"+action,{
        method:"POST",headers:{Authorization:"Bearer "+token,"content-type":"application/json"},
        body:JSON.stringify({reason:"Synthetic isolated moderation test only"})
      });
      expect((await getMe(old)).status).toBe(200);
      expect((await moderation("ban",old)).status).toBe(403);
      // Wait past the initial token's second so the prior regression is unambiguous.
      await new Promise(resolve=>setTimeout(resolve,1100));
      const ban=await moderation("ban",adminToken);
      expect(ban.status, await ban.clone().text()).toBe(200);
      expect((await getMe(old)).status).toBe(403);
      const cutoffBefore=(await pool.query("SELECT token_invalidated_at FROM users WHERE id=$1",[buyer])).rows[0].token_invalidated_at;
      expect(cutoffBefore).toBeInstanceOf(Date);
      const unban=await moderation("unban",adminToken);
      expect(unban.status,await unban.clone().text()).toBe(200);
      const after=(await pool.query("SELECT is_banned,token_invalidated_at FROM users WHERE id=$1",[buyer])).rows[0];
      expect(after.is_banned).toBe(false);expect(after.token_invalidated_at.getTime()).toBe(cutoffBefore.getTime());
      expect((await getMe(old)).status).toBe(401);
      // Use actual login after the cutoff's second; full same-second case is a separate precision test.
      await new Promise(resolve=>setTimeout(resolve,1100));
      const login=await fetch(base+"/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:emails[1],password:pw,eulaAccepted:true})});
      expect(login.status,await login.clone().text()).toBe(200);
      const body=await login.json();
      expect((await getMe(body.token)).status).toBe(200);
      const changedPassword = randomUUID();
      const change = await fetch(base+"/auth/change-password", {
        method:"POST", headers:{Authorization:"Bearer "+body.token,"content-type":"application/json"},
        body:JSON.stringify({currentPassword:pw,newPassword:changedPassword})
      });
      expect(change.status,await change.clone().text()).toBe(200);
      const replacement=await change.json();
      expect((await getMe(body.token)).status).toBe(401);
      expect((await getMe(replacement.token)).status).toBe(200);
      const changedEmail=randomUUID()+"@example.invalid";
      const email=await fetch(base+"/auth/change-email",{
        method:"POST",headers:{Authorization:"Bearer "+replacement.token,"content-type":"application/json"},
        body:JSON.stringify({password:changedPassword,newEmail:changedEmail})
      });
      expect(email.status,await email.clone().text()).toBe(200);
      const emailReplacement=await email.json();
      expect((await getMe(replacement.token)).status).toBe(401);
      expect((await getMe(emailReplacement.token)).status).toBe(200);
    } finally {
      vi.unstubAllGlobals();
      await new Promise<void>(resolve=>server.close(()=>resolve()));
      // This is a disposable DB; records are discarded with the complete cluster after the run.
    }
  },30000
);
