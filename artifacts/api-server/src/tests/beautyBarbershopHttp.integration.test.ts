import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { pool } from "@workspace/db";
import { generateToken } from "../lib/auth";
import beauty from "../routes/beauty";
import messages from "../routes/messages";
vi.mock("../lib/push", () => ({ sendPushToUser: vi.fn() }));
vi.mock("../lib/expo-push", () => ({ sendExpoPushToUser: vi.fn() }));
vi.mock("../lib/socketServer", () => ({ emitNewMessage: vi.fn(), emitConvUpdate: vi.fn(), emitAudioListened: vi.fn(), emitMsgDeleted: vi.fn() }));
vi.mock("../lib/fraudEngine", () => ({ assessMessage: vi.fn(), assessMassMessaging: vi.fn() }));

it.runIf(process.env.CATALOG_DB_TEST === "1")("barbershop sends messages, preserves source cards, recipient authorization and home identity gate on isolated PostgreSQL", async () => {
  const db = new URL(process.env.DATABASE_URL!);
  expect([db.hostname, db.pathname]).toEqual(["127.0.0.1", "/flexa_vitest"]);
  const server = express().use(express.json()).use(beauty, messages).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("No HTTP port");
  const users: number[] = [];
  let business: number | undefined;
  const newUser = async () => {
    const id = (await pool.query("INSERT INTO users(name,email,password_hash,country,role,is_admin,preferred_language) VALUES ('QA Barbershop',$1,'test-only','Haiti','user',false,'en') RETURNING id", [randomUUID() + "@example.invalid"])).rows[0].id as number;
    users.push(id);
    return id;
  };
  const request = async (user: number | null, path: string, status: number, body?: object) => {
    const response = await fetch("http://127.0.0.1:" + address.port + path, {
      method: body ? "POST" : "GET",
      headers: {"Content-Type": "application/json", ...(user ? {Authorization: "Bearer " + generateToken(user)} : {})},
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
    });
    const result = await response.json() as any;
    expect(response.status, path + " " + JSON.stringify(result)).toBe(status);
    return result;
  };
  try {
    const owner = await newUser(), buyer = await newUser(), stranger = await newUser();
    business = (await pool.query("INSERT INTO beauty_businesses(owner_id,business_type,name,country,city,status,identity_status,service_location_mode) VALUES ($1,'barbershop','QA Barbershop','Haiti','QA','approved','verified','both') RETURNING id",[owner])).rows[0].id as number;
    const serviceId = (await pool.query("INSERT INTO beauty_services(business_id,name,price_minor,service_location) VALUES ($1,'QA Haircut',1500,'at_business') RETURNING id",[business])).rows[0].id as number;
    const homeId = (await pool.query("INSERT INTO beauty_services(business_id,name,price_minor,service_location) VALUES ($1,'QA Home haircut',2500,'at_customer') RETURNING id",[business])).rows[0].id as number;
    const payload = {businessId: business, serviceId, serviceLocation: "at_business"};
    await request(null, "/beauty/conversations", 401, payload);
    await request(owner, "/beauty/conversations", 400, payload);
    const first = await request(buyer, "/beauty/conversations", 201, payload);
    expect(first).toMatchObject({beautyBusinessId: business, conversationType: "beauty", otherUserId: owner, cardInserted: true});
    const again = await request(buyer, "/beauty/conversations", 200, payload);
    expect(again).toMatchObject({id: first.id, cardInserted: false});
    const messagePath = "/conversations/" + first.id + "/messages";
    const sent = await request(buyer, messagePath, 201, {content: "QA hello", messageType: "text", clientMessageId: "qa-" + randomUUID()});
    expect(sent).toMatchObject({senderId: buyer, content: "QA hello"});
    await request(stranger, messagePath, 403, {content: "should fail", messageType: "text"});
    const reply = await request(owner, messagePath, 201, {content: "QA reply", messageType: "text", clientMessageId: "qa-" + randomUUID()});
    expect(reply).toMatchObject({senderId: owner, content: "QA reply"});
    const databaseMessages = await pool.query("SELECT sender_id, message_type, content FROM messages WHERE conversation_id=$1 ORDER BY id",[first.id]);
    expect(databaseMessages.rows.map(row => row.message_type)).toEqual(["beauty_card","text","text"]);
    expect(databaseMessages.rows[0].content).toContain("QA Haircut");
    const denied = await request(buyer, "/beauty/conversations", 403, {businessId: business, serviceId: homeId, serviceLocation: "at_customer"});
    expect(denied.code).toBe("CUSTOMER_IDENTITY_REQUIRED");
  } finally {
    await new Promise<void>(done => server.close(() => done()));
    if (business) {
      const ids = (await pool.query("SELECT id FROM conversations WHERE beauty_business_id=$1",[business])).rows.map(r=>r.id);
      await pool.query("DELETE FROM notifications WHERE user_id=ANY($1::int[]) OR actor_id=ANY($1::int[])",[users]);
      await pool.query("DELETE FROM messages WHERE conversation_id=ANY($1::int[])",[ids]);
      const link = (await pool.query("SELECT to_regclass('beauty_conversation_links') AS relation")).rows[0].relation;
      if (link) await pool.query("DELETE FROM beauty_conversation_links WHERE conversation_id=ANY($1::int[])",[ids]);
      await pool.query("DELETE FROM conversations WHERE id=ANY($1::int[])",[ids]);
      await pool.query("DELETE FROM beauty_businesses WHERE id=$1",[business]);
    }
    await pool.query("DELETE FROM users WHERE id=ANY($1::int[])",[users]);
  }
}, 35000);
