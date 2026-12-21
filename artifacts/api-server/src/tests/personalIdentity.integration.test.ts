import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pool } from "@workspace/db";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  confirmAdminMfa,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  inspectMfaKeys,
  requireAdminMfaIfEnrolled,
  rotateMfaBatch,
  upsertPendingMfaSecret,
} from "../lib/adminMfa";
import { generateToken } from "../lib/auth";
import { identityInventory } from "../lib/identityInventory";
import {
  countryPolicy,
  expireEvidence,
  identityMigrations,
} from "../lib/identityRetention";
import { eligibleCourier } from "../lib/personalDelivery";
import * as storage from "../lib/wasabi";
import delivery from "../routes/delivery";
import kyc from "../routes/kyc";
import listings from "../routes/listings";

vi.mock("../lib/push", () => ({ sendPushToUser: vi.fn(async () => {}) }));
vi.mock("../lib/expo-push", () => ({
  sendExpoPushToUser: vi.fn(async () => {}),
  sendNewOrderAlertsForSeller: vi.fn(async () => {}),
}));
// Requires an isolated disposable Postgres database initialized from the Drizzle schema.
describe.runIf(process.env.FLEXA_IDENTITY_TEST_DB === "1")(
  "identity HTTP and PostgreSQL",
  () => {
    const app = express();
    app.use(
      express.json({
        verify: (req, _res, b) => Object.assign(req, { rawBody: b }),
      }),
      kyc,
      delivery,
      listings,
    );
    let server: ReturnType<typeof app.listen>, base: string;
    let merchant: number, rep: number, admin: number;
    const secret = randomUUID();
    const call = (id: number, path: string, method = "GET", body?: object) =>
      fetch(base + path, {
        method,
        headers: {
          Authorization: "Bearer " + generateToken(id),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    beforeAll(async () => {
      const source = readFileSync(
        new URL("../lib/migrations.ts", import.meta.url),
        "utf8",
      );
      const migrations = [
        ...source.matchAll(
          /name: "users\.(kyc_columns_v1|identity_\w+_v2)",\s*sql: `([^`]+)`/g,
        ),
      ];
      expect(migrations).toHaveLength(4);
      const mfa = source.match(
        /CREATE TABLE IF NOT EXISTS admin_mfa_secrets [\s\S]*?ON admin_mfa_recovery_codes\(user_id\);/,
      );
      if (!mfa) throw Error("MFA migration missing");
      await pool.query(mfa[0]);
      vi.stubEnv(
        "ADMIN_MFA_KEYS_JSON",
        JSON.stringify({
          test: Buffer.from(randomUUID().slice(0, 32)).toString("base64"),
        }),
      );
      vi.stubEnv("ADMIN_MFA_ACTIVE_KEY_ID", "test");
      for (let i = 0; i < 2; i++)
        for (const m of migrations) await pool.query(m[2]);
      for (let i = 0; i < 2; i++)
        for (const migration of identityMigrations)
          await pool.query(migration.sql);
      vi.stubEnv(
        "IDV_COUNTRY_POLICIES",
        JSON.stringify({
          Haiti: {
            noticeUrl: "https://example.invalid/privacy",
            version: "v1",
            retentionDays: 7,
          },
        }),
      );
      const ids = [];
      for (const role of ["user", "user", "superadmin"]) {
        const {
          rows: [u],
        } = await pool.query(
          "INSERT INTO users(name,email,password_hash,country,role) VALUES('test',$1,'disabled','Haiti',$2) RETURNING id",
          [randomUUID() + "@example.invalid", role],
        );
        ids.push(u.id);
      }
      [merchant, rep, admin] = ids;
      server = app.listen(0, "127.0.0.1");
      await new Promise((r) => server.once("listening", r));
      base = "http://127.0.0.1:" + (server.address() as { port: number }).port;
    });
    afterAll(async () => {
      server?.close();
      vi.unstubAllEnvs();
      await pool.query("DELETE FROM notifications WHERE user_id=ANY($1)", [
        [merchant, rep, admin],
      ]);
      // Automatic moderation now creates the seller's system conversation.
      await pool.query(
        "DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE buyer_id=$1)",
        [merchant],
      );
      await pool.query("DELETE FROM conversations WHERE buyer_id=$1", [
        merchant,
      ]);
      await pool.query("DELETE FROM users WHERE id=ANY($1)", [
        [merchant, rep, admin],
      ]);
    });
    it("allows ordinary publication but refuses direct personal delivery activation", async () => {
      const {
        rows: [category],
      } = await pool.query(
        "INSERT INTO categories(name,slug) VALUES('Identity test',$1) RETURNING id",
        [randomUUID()],
      );
      try {
        const body = {
          categoryId: category.id,
          title: "Kitchen table",
          description: "Wood table",
          condition: "new",
          location: "Haiti",
          price: 2000,
          currency: "HTG",
          images: ["https://example.invalid/photo.jpg"],
        };
        const denied = await call(merchant, "/listings", "POST", {
          ...body,
          deliveryMethod: "self_delivery",
        });
        expect(denied.status, await denied.text()).toBe(403);
        const allowed = await call(merchant, "/listings", "POST", {
          ...body,
          deliveryMethod: "motorcycle",
        });
        expect(allowed.status).toBe(201);
        const listing = await allowed.json();
        await pool.query(
          "INSERT INTO promo_wallets(user_id,balance_usd) VALUES($1,100)",
          [rep],
        );
        const buy = (id = listing.id, method = "motorcycle") =>
          call(rep, "/listings/" + id + "/purchase", "POST", {
            paymentMethod: "wallet",
            paymentRef: randomUUID(),
            deliveryMethod: method,
            shipping: {
              name: "Test",
              phone: "55555555",
              street: "Test street",
              city: "Jacmel",
              region: "Sud-Est",
            },
          });
        const sale = await buy();
        expect(sale.status, await sale.text()).toBe(200);
        expect(
          (
            await pool.query(
              "SELECT payment_status FROM transactions WHERE listing_id=$1",
              [listing.id],
            )
          ).rows[0].payment_status,
        ).toBe("completed");
        expect(
          (await (await call(rep, "/kyc/status")).json()).identityStatus,
        ).toBe("NOT_VERIFIED");
        const personal = await call(merchant, "/listings", "POST", {
          ...body,
          title: "Other table",
          deliveryMethod: "self_delivery",
        });
        expect(personal.status).toBe(403);
        await pool.query("UPDATE users SET kyc_status='approved' WHERE id=$1", [
          merchant,
        ]);
        const active = await call(merchant, "/listings", "POST", {
          ...body,
          title: "Verified seller table",
          deliveryMethod: "self_delivery",
        });
        expect(active.status).toBe(201);
        const deliveryListing = await active.json();
        const purchase = await buy(deliveryListing.id, "self_delivery");
        expect(purchase.status, await purchase.text()).toBe(200);
        expect(
          (await (await call(rep, "/kyc/status")).json()).identityStatus,
        ).toBe("NOT_VERIFIED");
      } finally {
        await pool.query("DELETE FROM notifications WHERE user_id=ANY($1)", [
          [merchant, rep],
        ]);
        await pool.query("DELETE FROM wallet_transactions WHERE user_id=$1", [
          rep,
        ]);
        await pool.query("DELETE FROM promo_wallets WHERE user_id=$1", [rep]);
        await pool.query("DELETE FROM transactions WHERE user_id=$1", [rep]);
        await pool.query("DELETE FROM listings WHERE seller_id=$1", [merchant]);
        await pool.query("DELETE FROM categories WHERE id=$1", [category.id]);
        await pool.query(
          "UPDATE users SET kyc_status='not_submitted' WHERE id=$1",
          [merchant],
        );
      }
    });
    it("checks independent eligibility and overrides old seller approvals", async () => {
      expect(await eligibleCourier(merchant, "Haiti")).toBe(false);
      await pool.query(
        "INSERT INTO seller_identity_profiles(user_id,legal_full_name,date_of_birth,phone,email,country_of_residence,country_code,trade_name,business_address,id_document_type,identity_status) VALUES($1,'test','','','','Haiti','HT','','','passport','verified')",
        [merchant],
      );
      expect(await eligibleCourier(merchant, "Haiti")).toBe(true);
      const inventory = await identityInventory();
      expect(
        inventory.some(
          (row) =>
            row.source === "seller_profile" && row.category === "legacy_only",
        ),
      ).toBe(true);
      expect(
        inventory.every(
          (row) =>
            Object.keys(row).sort().join(",") === "accounts,category,source",
        ),
      ).toBe(true);
      expect(await eligibleCourier(merchant, "Canada")).toBe(false);
      expect(await eligibleCourier(rep, "Haiti", merchant)).toBe(false);
      for (const state of [
        "pending",
        "rejected",
        "revoked",
        "expired",
        "in_progress",
        "additional_information_required",
      ]) {
        await pool.query("UPDATE users SET kyc_status=$1 WHERE id=$2", [
          state,
          merchant,
        ]);
        expect(await eligibleCourier(merchant, "Haiti")).toBe(false);
      }
      await pool.query(
        "UPDATE users SET kyc_status='approved',kyc_expires_at=now()-interval '1 hour' WHERE id=$1",
        [merchant],
      );
      expect(await eligibleCourier(merchant, "Haiti")).toBe(false);
    });
    it("isolates reviewer metadata and documents", async () => {
      expect(
        (await call(rep, "/admin/kyc/" + merchant + "/documents")).status,
      ).toBe(403);
      const r = await call(admin, "/admin/kyc?status=expired");
      expect(r.status).toBe(200);
      const data = await r.json();
      expect(
        data.applications.some((a: { id: number }) => a.id === merchant),
      ).toBe(true);
      expect(JSON.stringify(data)).not.toContain("kyc_document_url");
    });
    it("requires independent consent, rotates the buyer PIN and blocks a revoked courier", async () => {
      const {
        rows: [order],
      } = await pool.query(
        "INSERT INTO deliveries(seller_id,buyer_id,driver_user_id,delivery_method,country,status,verification_code) VALUES($1,$2,$1,'motorcycle','Haiti','seller_delivering','old') RETURNING id",
        [merchant, admin],
      );
      try {
        vi.stubEnv("IDV_DELEGATION_ENABLED", "true");
        const path = "/delivery/" + order.id;
        const assign = () =>
          call(merchant, path + "/reassign", "POST", { representativeId: rep });
        expect((await assign()).status).toBe(403);
        await pool.query("UPDATE users SET kyc_status='approved' WHERE id=$1", [
          rep,
        ]);
        expect((await assign()).status).toBe(403);
        expect(
          (
            await call(rep, "/kyc/representative", "PUT", {
              merchantId: merchant,
            })
          ).status,
        ).toBe(204);
        vi.stubEnv("IDV_DELEGATION_ENABLED", "false");
        expect((await assign()).status).toBe(403);
        vi.stubEnv("IDV_DELEGATION_ENABLED", "true");
        expect((await assign()).status).toBe(204);
        const {
          rows: [d],
        } = await pool.query(
          "SELECT verification_code,driver_user_id FROM deliveries WHERE id=$1",
          [order.id],
        );
        expect(d.driver_user_id).toBe(rep);
        expect(d.verification_code).not.toBe("old");
        const arrival = await call(rep, path + "/seller-status", "PATCH", {
          status: "seller_arrived",
        });
        expect(arrival.status).toBe(200);
        expect((await arrival.json()).delivery).not.toHaveProperty(
          "verificationCode",
        );
        expect(
          (
            await call(merchant, path + "/seller-verify-code", "POST", {
              code: d.verification_code,
            })
          ).status,
        ).toBe(403);
        await pool.query("UPDATE users SET kyc_status='revoked' WHERE id=$1", [
          rep,
        ]);
        expect(
          (
            await call(rep, path + "/seller-status", "PATCH", {
              status: "seller_arrived",
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await call(rep, path + "/seller-verify-code", "POST", {
              code: d.verification_code,
            })
          ).status,
        ).toBe(403);
        expect((await call(rep, "/delivery/tracking/" + order.id)).status).toBe(
          403,
        );
      } finally {
        await pool.query("DELETE FROM deliveries WHERE id=$1", [order.id]);
        await pool.query(
          "UPDATE users SET kyc_status='not_submitted',representative_for=NULL WHERE id=$1",
          [rep],
        );
        await pool.query("DELETE FROM identity_history WHERE subject=$1", [
          rep,
        ]);
      }
    });
    it("rolls back the identity migrations and preserves existing accounts", async () => {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        await c.query("CREATE SCHEMA test_identity_upgrade");
        await c.query("SET LOCAL search_path TO test_identity_upgrade");
        await c.query("CREATE TABLE users(id integer primary key)");
        await c.query("INSERT INTO users VALUES(1)");
        await c.query("SAVEPOINT upgrade");
        const source = readFileSync(
          new URL("../lib/migrations.ts", import.meta.url),
          "utf8",
        );
        const statements = [
          ...source.matchAll(
            /name: "users\.(kyc_columns_v1|identity_\w+_v2)",\s*sql: `([^`]+)`/g,
          ),
        ].map((m) => m[2]);
        for (const statement of [
          ...statements,
          ...identityMigrations.map((m) => m.sql),
        ]) {
          await c.query(statement);
        }
        expect(
          (await c.query("SELECT kyc_status FROM users")).rows[0].kyc_status,
        ).toBe("not_submitted");
        await c.query("ROLLBACK TO upgrade");
        expect((await c.query("SELECT * FROM users")).rows).toEqual([
          { id: 1 },
        ]);
      } finally {
        await c.query("ROLLBACK");
        c.release();
      }
    });
    it("denies missing country policy, unenrolled MFA and non-reviewer roles", async () => {
      expect(countryPolicy("Canada")).toBeNull();
      expect(
        (await call(admin, "/admin/kyc/" + rep + "/documents")).status,
      ).toBe(403);
      try {
        for (const role of ["support", "finance", "admin"]) {
          await pool.query("UPDATE users SET role=$1 WHERE id=$2", [
            role,
            admin,
          ]);
          expect((await call(admin, "/admin/kyc")).status).toBe(403);
        }
      } finally {
        await pool.query("UPDATE users SET role='superadmin' WHERE id=$1", [
          admin,
        ]);
      }
    });
    it("binds enrollment to the account, rotates ciphertext and consumes each OTP only once", async () => {
      // RFC 6238 test key (base32) and first SHA1 time step.
      const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
      const time = vi.spyOn(Date, "now").mockReturnValue(59000);
      try {
        expect(await upsertPendingMfaSecret(admin, secret)).toBe(true);
        const encrypted = async () =>
          (
            await pool.query(
              "SELECT secret_encrypted FROM admin_mfa_secrets WHERE user_id=$1",
              [admin],
            )
          ).rows[0].secret_encrypted;
        expect(await encrypted()).toMatch(/^v1\.test\./);
        expect(await encrypted()).not.toContain(secret);
        const codes = await confirmAdminMfa(admin, "287082");
        expect(codes).toHaveLength(8);
        expect(await confirmAdminMfa(admin, "287082")).toBeNull();
        expect(await upsertPendingMfaSecret(admin, generateTotpSecret())).toBe(
          false,
        );
        expect(await requireAdminMfaIfEnrolled(admin, "287082")).not.toBeNull();
        const pairs = JSON.parse(process.env.ADMIN_MFA_KEYS_JSON ?? "{}");
        const next = Buffer.from(randomUUID().slice(0, 32)).toString("base64");
        vi.stubEnv(
          "ADMIN_MFA_KEYS_JSON",
          JSON.stringify({ ...pairs, second: next }),
        );
        vi.stubEnv("ADMIN_MFA_ACTIVE_KEY_ID", "second");
        expect((await inspectMfaKeys()).previous).toBeGreaterThan(0);
        vi.stubEnv("ADMIN_MFA_KEYS_JSON", JSON.stringify({ second: next }));
        await expect(inspectMfaKeys()).rejects.toThrow();
        vi.stubEnv(
          "ADMIN_MFA_KEYS_JSON",
          JSON.stringify({ ...pairs, second: next }),
        );
        await rotateMfaBatch();
        expect((await inspectMfaKeys()).previous).toBe(0);
        expect(await encrypted()).toMatch(/^v1\.second\./);
        const [a, b] = await Promise.all(
          [1, 2].map(() => requireAdminMfaIfEnrolled(admin, codes?.[0])),
        );
        expect([a, b].filter((code) => code === null)).toHaveLength(1);
        expect(
          (
            await pool.query(
              "SELECT code_hash FROM admin_mfa_recovery_codes WHERE user_id=$1",
              [admin],
            )
          ).rows.every((row) => !codes?.includes(row.code_hash)),
        ).toBe(true);
        vi.stubEnv("ADMIN_MFA_KEYS_JSON", JSON.stringify(pairs));
        expect(
          await requireAdminMfaIfEnrolled(admin, codes?.[1]),
        ).not.toBeNull();
      } finally {
        time.mockRestore();
        vi.stubEnv("ADMIN_MFA_ACTIVE_KEY_ID", "test");
        await pool.query(
          "DELETE FROM admin_mfa_recovery_codes WHERE user_id=$1",
          [admin],
        );
        await pool.query("DELETE FROM admin_mfa_secrets WHERE user_id=$1", [
          admin,
        ]);
      }
    });
    it("rejects missing driver consent, cross-account links and generic document sources", async () => {
      expect(
        (await call(rep, "/delivery/application/upload", "POST", {})).status,
      ).toBe(403);
      const key = "driver-docs/" + merchant + "/" + randomUUID() + ".jpg";
      const url =
        "/api/delivery/application/document?key=" + encodeURIComponent(key);
      for (const photoNationalId of [
        url,
        "https://example.invalid/" + key,
        "/api/delivery/application/document?key=driver-docs/" +
          rep +
          "/unused.jpg",
      ]) {
        expect([400, 409]).toContain(
          (
            await call(rep, "/delivery/application/draft", "PUT", {
              photoNationalId,
            })
          ).status,
        );
      }
      expect((await call(rep, url.slice(4))).status).toBe(403);
    });
    it("redacts the driver queue and audits a single MFA-authorized preview", async () => {
      const {
        rows: [reviewer],
      } = await pool.query(
        "INSERT INTO users(name,email,password_hash,country,role) VALUES('qa',$1,'disabled','Haiti','superadmin') RETURNING id",
        [randomUUID() + "@example.invalid"],
      );
      const keys = [randomUUID(), randomUUID()].map(
        (k) => "driver-docs/" + rep + "/" + k + ".jpg",
      );
      const urls = keys.map(
        (key) =>
          "/api/delivery/application/document?key=" + encodeURIComponent(key),
      );
      const config = vi
        .spyOn(storage, "privateIdentityStorage")
        .mockReturnValue(true);
      const sign = vi
        .spyOn(storage, "getSignedStreamUrl")
        .mockResolvedValue("https://storage.invalid/fixture");
      try {
        const {
          rows: [app],
        } = await pool.query(
          "INSERT INTO driver_applications(user_id,first_name,last_name,date_of_birth,address,city,country,whatsapp_number,call_phone,photo_national_id,face_photo_holding_id,bank_account_number,status,vehicle_type) VALUES($1,'test','test','1990-01-01','','','Haiti','','',$2,$3,'private-bank-fixture','pending','other') RETURNING id",
          [rep, ...urls],
        );
        const route = "/admin/delivery/applications/" + app.id;
        const queue = await call(reviewer.id, "/admin/delivery/applications");
        expect(queue.status).toBe(200);
        const summary = (await queue.json()).applications.find(
          (a: { id: number }) => a.id === app.id,
        );
        expect(summary).toBeDefined();
        expect(summary).not.toHaveProperty("photoNationalId");
        expect(summary).not.toHaveProperty("bankAccountNumber");
        expect((await call(reviewer.id, route + "/evidence")).status).toBe(403);
        expect((await call(rep, route + "/evidence")).status).toBe(403);
        await pool.query(
          "INSERT INTO admin_mfa_secrets(user_id,secret_encrypted,enabled) VALUES($1,$2,true)",
          [reviewer.id, generateTotpSecret()],
        );
        await rotateMfaBatch();
        const codes = generateRecoveryCodes(4);
        for (const code of codes)
          await pool.query(
            "INSERT INTO admin_mfa_recovery_codes(user_id,code_hash) VALUES($1,$2)",
            [reviewer.id, hashRecoveryCode(code)],
          );
        const request = (code: string, approval = false) =>
          fetch(base + route + (approval ? "/approve" : "/evidence"), {
            method: approval ? "PATCH" : "GET",
            headers: {
              Authorization: "Bearer " + generateToken(reviewer.id),
              "x-admin-mfa-code": code,
              "Content-Type": "application/json",
            },
            body: approval ? "{}" : undefined,
          });
        expect((await request(codes[0], true)).status).toBe(409);
        expect((await request(codes[1])).status).toBe(409);
        expect(sign).not.toHaveBeenCalled();
        for (const key of keys)
          await pool.query(
            "INSERT INTO identity_evidence(object_key,subject,fingerprint,delete_after) VALUES($1,$2,$3,now()+interval '1 day')",
            [key, rep, randomUUID()],
          );
        expect((await request(codes[2])).status).toBe(200);
        await pool.query(
          "UPDATE identity_evidence SET delete_after=now() WHERE subject=$1",
          [rep],
        );
        expect((await request(codes[3], true)).status).toBe(409);
        expect(
          (
            await pool.query(
              "SELECT status FROM driver_applications WHERE id=$1",
              [app.id],
            )
          ).rows[0].status,
        ).toBe("pending");
        expect(sign).toHaveBeenCalledTimes(2);
        expect(
          (
            await pool.query(
              "SELECT id FROM identity_history WHERE subject=$1 AND actor=$2 AND event=$3",
              [rep, reviewer.id, "driver_preview_" + app.id],
            )
          ).rowCount,
        ).toBe(1);
      } finally {
        config.mockRestore();
        sign.mockRestore();
        await pool.query("DELETE FROM driver_applications WHERE user_id=$1", [
          rep,
        ]);
        await pool.query("DELETE FROM identity_evidence WHERE subject=$1", [
          rep,
        ]);
        await pool.query("DELETE FROM users WHERE id=$1", [reviewer.id]);
      }
    });
    it("retries failed deletions without blocking later expired evidence", async () => {
      const keys = [randomUUID(), randomUUID()].map(
        (id) => "kyc/" + id + ".jpg",
      );
      const config = vi
        .spyOn(storage, "privateIdentityStorage")
        .mockReturnValue(true);
      const remove = vi
        .spyOn(storage, "removeIdentityImage")
        .mockImplementation(async (key) => {
          if (key === keys[0]) throw Error();
        });
      try {
        await pool.query(
          "INSERT INTO identity_evidence(object_key,subject,fingerprint,delete_after) VALUES ($1,$3,'test',now()-interval '2 days'),($2,$3,'test',now()-interval '1 day')",
          [...keys, rep],
        );
        await expireEvidence();
        expect(
          (
            await pool.query(
              "SELECT object_key FROM identity_evidence WHERE object_key=ANY($1)",
              [keys],
            )
          ).rows,
        ).toEqual([{ object_key: keys[0] }]);
        remove.mockResolvedValue(undefined);
        await expireEvidence();
        expect(
          (
            await pool.query(
              "SELECT object_key FROM identity_evidence WHERE object_key=ANY($1)",
              [keys],
            )
          ).rowCount,
        ).toBe(0);
      } finally {
        config.mockRestore();
        remove.mockRestore();
        await pool.query(
          "DELETE FROM identity_evidence WHERE object_key=ANY($1)",
          [keys],
        );
      }
    });
    it("rejects corrupt, duplicate and cross-account evidence before review and purges withdrawals", async () => {
      const users: number[] = [];
      const sign = vi
        .spyOn(storage, "getSignedStreamUrl")
        .mockResolvedValue("https://storage.invalid/test-only");
      const configured = vi
        .spyOn(storage, "privateIdentityStorage")
        .mockReturnValue(true);
      const put = vi
        .spyOn(storage, "storeIdentityImage")
        .mockImplementation(async () => "kyc/" + randomUUID() + ".jpg");
      const remove = vi
        .spyOn(storage, "removeIdentityImage")
        .mockResolvedValue(undefined);
      vi.stubEnv("IDV_EVIDENCE_SECRET", randomUUID());
      vi.stubEnv("IDV_MANUAL_COUNTRIES", "Haiti");
      try {
        for (let i = 0; i < 2; i++) {
          const {
            rows: [u],
          } = await pool.query(
            "INSERT INTO users(name,email,password_hash,country) VALUES('upload',$1,'disabled','Haiti') RETURNING id",
            [randomUUID() + "@example.invalid"],
          );
          users.push(u.id);
        }
        const fixture = (color: string) =>
          new Blob(
            [
              new Uint8Array(
                execFileSync("ffmpeg", [
                  "-v",
                  "error",
                  "-f",
                  "lavfi",
                  "-i",
                  "color=" + color + ":s=128x128",
                  "-threads",
                  "1",
                  "-frames:v",
                  "1",
                  "-f",
                  "image2pipe",
                  "-c:v",
                  "png",
                  "pipe:1",
                ]),
              ),
            ],
            { type: "image/png" },
          );
        const front = fixture("blue"),
          selfie = fixture("red");
        const submit = (id: number, face: Blob, version = "v1") => {
          const form = new FormData();
          for (const [k, v] of Object.entries({
            country: "Haiti",
            docType: "passport",
            consent: "true",
            version,
          }))
            form.append(k, v);
          form.append("document", front, "front.png");
          form.append("selfie", face, "selfie.png");
          return fetch(base + "/kyc/submit", {
            method: "POST",
            headers: { Authorization: "Bearer " + generateToken(id) },
            body: form,
          });
        };
        expect((await submit(users[0], selfie, "old")).status).toBe(403);
        expect(
          (await submit(users[0], front.slice(0, 33, "image/png"))).status,
        ).toBe(400);
        expect((await submit(users[0], front)).status).toBe(409);
        expect(put).not.toHaveBeenCalled();
        expect(
          (await call(users[0], "/kyc/draft", "PUT", { docType: "passport" }))
            .status,
        ).toBe(204);
        expect(
          (await (await call(users[0], "/kyc/status")).json()).draftType,
        ).toBe("passport");
        expect((await submit(users[0], selfie)).status).toBe(200);
        expect((await submit(users[0], selfie)).status).toBe(409);
        expect((await submit(users[1], selfie)).status).toBe(409);
        expect(put).toHaveBeenCalledTimes(2);
        const codes = generateRecoveryCodes(5);
        await pool.query(
          "INSERT INTO admin_mfa_secrets(user_id,secret_encrypted,enabled) VALUES($1,$2,true)",
          [admin, generateTotpSecret()],
        );
        await rotateMfaBatch();
        for (const code of codes)
          await pool.query(
            "INSERT INTO admin_mfa_recovery_codes(user_id,code_hash) VALUES($1,$2)",
            [admin, hashRecoveryCode(code)],
          );
        const review = (code: string, body?: object) =>
          fetch(
            base + "/admin/kyc/" + users[0] + (body ? "/decide" : "/documents"),
            {
              method: body ? "PATCH" : "GET",
              headers: {
                Authorization: "Bearer " + generateToken(admin),
                "x-admin-mfa-code": code,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(body),
            },
          );
        expect((await review("invalid")).status).toBe(403);
        expect(sign).not.toHaveBeenCalled();
        await pool.query(
          "UPDATE identity_evidence SET subject=$1 WHERE subject=$2",
          [users[1], users[0]],
        );
        expect((await review(codes[4])).status).toBe(404);
        expect(sign).not.toHaveBeenCalled();
        await pool.query(
          "UPDATE identity_evidence SET subject=$1 WHERE subject=$2",
          [users[0], users[1]],
        );
        expect((await review(codes[0])).status).toBe(200);
        expect(sign).toHaveBeenCalledTimes(2);
        expect(sign).toHaveBeenCalledWith(expect.stringMatching(/^kyc\//), 90);
        expect((await review(codes[0])).status).toBe(403);
        const { submittedAt } = await (
          await call(users[0], "/kyc/status")
        ).json();
        expect(
          (await review(codes[1], { decision: "reject", submittedAt })).status,
        ).toBe(400);
        const rejection = {
          decision: "reject",
          rejectionReason: "Unreadable evidence",
          submittedAt,
        };
        expect(
          (await review(codes[2], { ...rejection, submittedAt: "2001-01-01" }))
            .status,
        ).toBe(409);
        expect((await review(codes[3], rejection)).status).toBe(200);
        const audit = await (
          await call(admin, "/admin/kyc/" + users[0] + "/history")
        ).json();
        expect(JSON.stringify(audit)).not.toContain("Unreadable evidence");
        expect(audit.history.map((h: { event: string }) => h.event)).toEqual([
          "reject",
          "kyc_document_access",
          "pending",
        ]);
        expect((await call(users[0], "/kyc/appeal", "POST", {})).status).toBe(
          204,
        );
        expect((await call(users[0], "/kyc/appeal", "POST", {})).status).toBe(
          409,
        );
        expect((await call(users[0], "/kyc/evidence", "DELETE")).status).toBe(
          204,
        );
        await expireEvidence();
        expect(remove).toHaveBeenCalledTimes(2);
        expect(
          (
            await pool.query(
              "SELECT * FROM identity_evidence WHERE subject=ANY($1)",
              [users],
            )
          ).rowCount,
        ).toBe(0);
      } finally {
        sign.mockRestore();
        configured.mockRestore();
        put.mockRestore();
        remove.mockRestore();
        await pool.query(
          "DELETE FROM identity_evidence WHERE subject=ANY($1)",
          [users],
        );
        await pool.query("DELETE FROM notifications WHERE user_id=ANY($1)", [
          users,
        ]);
        await pool.query("DELETE FROM users WHERE id=ANY($1)", [users]);
      }
    });
    it("resumes the same hosted attempt, rejects forged callbacks, consumes one signed final event", async () => {
      for (const [k, v] of Object.entries({
        IDV_HOSTED_ENABLED: "true",
        IDV_APPROVED_COUNTRIES: "Haiti",
        IDV_PROVIDER_TOKEN: "test",
        IDV_WEBHOOK_SECRET: secret,
        IDV_CAPTURE_ORIGIN: "https://capture.invalid",
        RESTAURANT_IDV_PROVIDER_URL: "https://provider.invalid",
        IDV_MIN_CONFIDENCE: "0.95",
      }))
        vi.stubEnv(k, v);

      const ids: string[] = [];
      const original = globalThis.fetch;
      const spy = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation((url, opts) => {
          if (String(url) === "https://provider.invalid/sessions") {
            ids.push(JSON.parse(String(opts?.body)).session);
            return Promise.resolve(
              Response.json({ url: "https://capture.invalid/resume" }),
            );
          }
          return original(url, opts);
        });
      try {
        for (let i = 0; i < 2; i++)
          expect(
            (
              await call(rep, "/kyc/session", "POST", {
                country: "Haiti",
                consent: true,
                version: "v1",
              })
            ).status,
          ).toBe(200);
        expect(ids[0]).toBeTruthy();
        expect(ids[0]).toBe(ids[1]);
        const body = JSON.stringify({
          session: ids[0],
          final: true,
          country: "Haiti",
          decision: "inconclusive",
        });
        const t = String(Math.floor(Date.now() / 1000));
        const send = (signature: string) =>
          fetch(base + "/kyc/provider-event", {
            method: "POST",
            body,
            headers: {
              "Content-Type": "application/json",
              "x-idv-time": t,
              "x-idv-signature": signature,
            },
          });
        expect((await send("invalid")).status).toBe(403);
        for (let i = 0; i < 2; i++)
          expect(
            (
              await send(
                createHmac("sha256", secret)
                  .update(t + "." + body)
                  .digest("hex"),
              )
            ).status,
          ).toBe(204);
        expect(
          (
            await call(rep, "/kyc/session", "POST", {
              country: "Haiti",
              consent: true,
              version: "v1",
            })
          ).status,
        ).toBe(409);
        const status = await (await call(rep, "/kyc/status")).json();
        expect(status.identityStatus).toBe("PENDING_REVIEW");
        expect(status.history).toHaveLength(2);
        await pool.query(
          "UPDATE users SET kyc_delete_after=now()-interval '1 hour' WHERE id=$1",
          [rep],
        );
        await expireEvidence();
        expect(
          (await (await call(rep, "/kyc/status")).json()).identityStatus,
        ).toBe("ADDITIONAL_INFORMATION_REQUIRED");
        expect((await call(rep, "/kyc/evidence", "DELETE")).status).toBe(204);
        expect(await eligibleCourier(rep, "Haiti")).toBe(false);
      } finally {
        spy.mockRestore();
      }
    });
  },
);
