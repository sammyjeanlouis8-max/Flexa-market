import { describe, expect, it, vi } from "vitest";
import express from "express";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { ensureTranslationIndex } from "../lib/translationIndex";
import { pool } from "@workspace/db";
import { generateToken, hashPassword } from "../lib/auth";
import blocks from "../routes/blocks";
import reports from "../routes/reports";
import digital from "../routes/digitalServices";
import users from "../routes/users";
import translations from "../routes/translation";
import messages from "../routes/messages";
import chatbot from "../routes/chatbot";
import scan from "../routes/smartScan";
import { completeChat } from "../lib/flexaAi";
import { fetchSmartScanWasabiImage } from "../lib/smartScanWasabi";
import { runSupportTools } from "../lib/chatbotTools";

vi.mock("../lib/smartScanWasabi", () => ({
  fetchSmartScanWasabiImage: vi.fn(),
}));
vi.mock("../lib/chatbotTools", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/chatbotTools")>()),
  runSupportTools: vi.fn(),
}));

vi.mock("../lib/flexaAi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/flexaAi")>()),
  completeChat: vi.fn(async () => ({
    text: '{"translatedText":"Bonjou","detectedLanguage":"English"}',
  })),
}));

// Only run against an explicitly opted-in disposable local database.
describe.runIf(process.env.FLEXA_LOCAL_PRIVACY_TEST === "1")(
  "native privacy (PostgreSQL)",
  () => {
    it("repairs a legacy cache with duplicate rows and can run twice", async () => {
      expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(`CREATE TEMP TABLE message_translations (
          id serial PRIMARY KEY, message_id integer, target_language text, translated_text text
        ) ON COMMIT DROP`);
        await client.query(
          "CREATE INDEX message_translations_msg_lang_idx ON message_translations(message_id, target_language)",
        );
        await client.query(`INSERT INTO message_translations(message_id, target_language, translated_text)
          VALUES (1,'ht','old'),(1,'ht','new'),(1,'en','other')`);
        await client.query(ensureTranslationIndex);
        await client.query(ensureTranslationIndex);
        const rows = await client.query(
          "SELECT translated_text FROM message_translations ORDER BY id",
        );
        expect(rows.rows.map((row) => row.translated_text)).toEqual([
          "new",
          "other",
        ]);
        await client.query(`INSERT INTO message_translations(message_id, target_language, translated_text)
          VALUES (1,'ht','next') ON CONFLICT (message_id,target_language) DO UPDATE SET translated_text = EXCLUDED.translated_text`);
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    });
    it("protects cached and fresh text, removes personal data and preserves the other participant", async () => {
      expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
      await pool.query(ensureTranslationIndex);
      const app = express()
        .use(express.json())
        .use(
          users,
          translations,
          messages,
          chatbot,
          scan,
          blocks,
          reports,
          digital,
        );
      const server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string")
        throw Error("Missing test port");
      const query = async (sql: string, ...args: unknown[]) =>
        (await pool.query(sql, args)).rows[0];
      const request = (
        uid: number,
        path: string,
        body: object = {},
        method = "POST",
      ) =>
        fetch("http://127.0.0.1:" + address.port + path, {
          method,
          headers: {
            Authorization: "Bearer " + generateToken(uid, Math.floor(Date.now() / 1000)),
            "Content-Type": "application/json",
          },
          body: method === "GET" ? undefined : JSON.stringify(body),
        });
      try {
        const password = randomUUID();
        const hash = hashPassword(password);
        const create = async () =>
          (
            await query(
              "INSERT INTO users(name,email,password_hash,country) VALUES('Test',$1,$2,'US') RETURNING id",
              randomUUID() + "@example.invalid",
              hash,
            )
          ).id;
        const [owner, buyer, other] = await Promise.all([
          create(),
          create(),
          create(),
        ]);
        const admin = await create();
        await query(
          "UPDATE users SET is_super_admin=true, is_admin=true WHERE id=$1",
          admin,
        );
        const category = await query(
          "INSERT INTO categories(name,slug) VALUES('Test',$1) RETURNING id",
          randomUUID(),
        );
        const listing = await query(
          "INSERT INTO listings(seller_id,title,description,price,category_id,location,images) VALUES($1,'private','text',1,$2,'here','{photo}') RETURNING id",
          owner,
          category.id,
        );
        const conv = await query(
          "INSERT INTO conversations(buyer_id,seller_id,last_message) VALUES($1,$2,'secret') RETURNING id",
          buyer,
          owner,
        );
        const send = async (id: number) =>
          (
            await query(
              "INSERT INTO messages(conversation_id,sender_id,content,media_url) VALUES($1,$2,'secret','photo') RETURNING id",
              conv.id,
              id,
            )
          ).id;
        const theirs = await send(buyer);
        const first = await send(owner);
        const second = await send(owner);
        await query(
          "INSERT INTO notifications(user_id,actor_id,type,message) VALUES($1,$2,'test','secret')",
          owner,
          buyer,
        );
        const translate = (id: number, uid: number, aiConsent?: string) =>
          request(uid, "/messages/" + id + "/translate", {
            targetLanguage: "ht",
            aiConsent,
          });
        const legacyChat = await request(owner, "/chatbot/message", {
          messages: [{ role: "user", content: "I need help with my order" }],
        });
        expect(legacyChat.status).toBe(200);
        expect(await legacyChat.json()).toMatchObject({
          content: expect.any(String),
          deepLinks: expect.arrayContaining(["/support"]),
          knowledgeFallback: true,
          provider: "knowledge",
        });
        expect(runSupportTools).not.toHaveBeenCalled();
        expect(
          (await request(owner, "/chatbot/message", { messages: [] })).status,
        ).toBe(400);
        const photo = await request(admin, "/smart-scan/photo", {
          wasabiKey: "uploads/smart-scan/test.jpg",
        });
        expect(photo.status).toBe(403);
        expect(await photo.json()).toMatchObject({
          code: "AI_CONSENT_REQUIRED",
          error: expect.stringContaining("flexamarket.com/smart-scan"),
        });
        expect(fetchSmartScanWasabiImage).not.toHaveBeenCalled();
        expect((await translate(first, buyer)).status).toBe(403);
        await query("UPDATE messages SET content='Hello' WHERE id=$1", first);
        expect((await translate(first, other)).status).toBe(403);
        expect(await (await translate(first, buyer)).json()).toMatchObject({
          translatedText: "Bonjou",
          provider: "local",
          fromCache: false,
        });
        expect(
          await query(
            "SELECT * FROM message_translations WHERE message_id=$1",
            first,
          ),
        ).toBeUndefined();
        expect(
          (
            await request(owner, "/chatbot/message", {
              aiConsent: "photo-v1",
              messages: [{ role: "user", content: "test" }],
            })
          ).status,
        ).toBe(403);
        expect(
          await (
            await request(admin, "/smart-scan/photo", { aiConsent: "chat-v1" })
          ).json(),
        ).toMatchObject({ code: "AI_CONSENT_REQUIRED" });
        expect((await translate(first, other, "translation-v1")).status).toBe(
          403,
        );
        expect((await translate(first, buyer, "chat-v1")).status).toBe(403);
        expect(completeChat).not.toHaveBeenCalled();
        expect(
          await (await translate(first, buyer, "translation-v1")).json(),
        ).toMatchObject({ translatedText: "Bonjou", fromCache: false });
        expect((await translate(first, other)).status).toBe(403);
        expect(await (await translate(first, owner)).json()).toMatchObject({
          fromCache: true,
        });
        expect(completeChat).toHaveBeenCalledTimes(1);
        expect(
          (
            await request(
              owner,
              "/conversations/" + conv.id + "/messages/" + first,
              {},
              "DELETE",
            )
          ).status,
        ).toBe(200);
        expect((await translate(first, buyer)).status).toBe(404);
        expect((await translate(second, buyer, "translation-v1")).status).toBe(
          200,
        );
        // Digital tables are installed at API startup rather than by Drizzle push.
        await query(
          "CREATE TABLE IF NOT EXISTS digital_service_listings (id serial primary key, seller_id integer, title text, status text)",
        );
        const gig = await query(
          "INSERT INTO digital_service_listings(seller_id,title,status) VALUES($1,'Test','published') RETURNING id",
          owner,
        );
        const report = {
          targetType: "digital_listing",
          targetId: gig.id,
          reason: "Spam",
        };
        expect((await request(buyer, "/reports", report)).status).toBe(201);
        expect((await request(buyer, "/reports", report)).status).toBe(409);
        expect(
          await (await request(admin, "/admin/reports", {}, "GET")).json(),
        ).toContainEqual(expect.objectContaining(report));
        expect(
          (await request(buyer, "/users/" + owner + "/block")).status,
        ).toBe(201);
        expect(
          (
            await request(
              buyer,
              "/services/digital/profiles/" + owner,
              {},
              "GET",
            )
          ).status,
        ).toBe(404);
        expect(
          (
            await request(buyer, "/services/digital/conversations", {
              sellerId: owner,
            })
          ).status,
        ).toBe(403);
        expect(
          (
            await request(owner, "/conversations/" + conv.id + "/messages", {
              content: "blocked",
            })
          ).status,
        ).toBe(403);
        expect(
          (await request(owner, "/users/me", { password: "wrong" }, "DELETE"))
            .status,
        ).toBe(401);
        expect(
          (await request(owner, "/users/me", { password }, "DELETE")).status,
        ).toBe(200);
        expect(
          await query("SELECT is_banned,name FROM users WHERE id=$1", owner),
        ).toEqual({ is_banned: true, name: "[Deleted Account]" });
        expect(
          await query(
            "SELECT content,media_url,is_deleted FROM messages WHERE id=$1",
            second,
          ),
        ).toEqual({ content: "", media_url: null, is_deleted: true });
        expect(
          await query(
            "SELECT * FROM message_translations WHERE message_id IN ($1,$2)",
            first,
            second,
          ),
        ).toBeUndefined();
        expect(
          await query("SELECT * FROM notifications WHERE user_id=$1", owner),
        ).toBeUndefined();
        expect(
          await query(
            "SELECT last_message FROM conversations WHERE id=$1",
            conv.id,
          ),
        ).toEqual({ last_message: null });
        expect(
          await query("SELECT content FROM messages WHERE id=$1", theirs),
        ).toEqual({ content: "secret" });
        expect(
          await query(
            "SELECT status,lifecycle_status,images FROM listings WHERE id=$1",
            listing.id,
          ),
        ).toEqual({
          status: "deleted",
          lifecycle_status: "archived",
          images: [],
        });
      } finally {
        server.close();
      }
    }, 30000);
  },
);
