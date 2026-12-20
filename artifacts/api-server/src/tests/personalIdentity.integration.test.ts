import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import express from "express";
import { readFileSync } from "node:fs";
import { randomUUID, createHmac } from "node:crypto";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import { eligibleCourier } from "../lib/personalDelivery";
import listings from "../routes/listings";
import delivery from "../routes/delivery";
import kyc from "../routes/kyc";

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
      for (let i = 0; i < 2; i++)
        for (const m of migrations) await pool.query(m[2]);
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
        expect((await assign()).status).toBe(204);
        const {
          rows: [d],
        } = await pool.query(
          "SELECT verification_code,driver_user_id FROM deliveries WHERE id=$1",
          [order.id],
        );
        expect(d.driver_user_id).toBe(rep);
        expect(d.verification_code).not.toBe("old");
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
    it("resumes the same hosted attempt, rejects forged callbacks, consumes one signed final event", async () => {
      for (const [k, v] of Object.entries({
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
            })
          ).status,
        ).toBe(409);
        const status = await (await call(rep, "/kyc/status")).json();
        expect(status.identityStatus).toBe("PENDING_REVIEW");
        expect(status.history).toHaveLength(2);
        expect(await eligibleCourier(rep, "Haiti")).toBe(false);
      } finally {
        spy.mockRestore();
      }
    });
  },
);
