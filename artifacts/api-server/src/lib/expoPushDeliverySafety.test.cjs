"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function harness({ apnsAccepted = false, deleteFails = false } = {}) {
  const paired = [
    { token: "apns:raw", deviceId: "iphone-1" },
    { token: "ExpoPushToken[iphone]", deviceId: "iphone-1" },
    { token: "ExpoPushToken[android]", deviceId: "android-1" },
  ];
  const tokens = { userId: "userId", token: "token", deviceId: "deviceId", id: "id" };
  const users = { id: "id", notifyPush: "notifyPush" };
  const notifications = { id: "id", userId: "userId", isRead: "isRead" };
  const sent = [];
  const db = {
    select: () => ({
      from: table => ({ where: async () => table === tokens ? paired : table === users ? [{ notifyPush: true }] : [] }),
    }),
    delete: () => ({ where: () => ({
      returning: async () => {
        if (deleteFails) throw new Error("database unavailable");
        return [{ id: 1 }];
      },
    }) }),
  };
  const logger = { info() {}, warn() {}, error() {} };
  const modules = {
    "@workspace/db": { db, expoPushTokensTable: tokens, usersTable: users, notificationsTable: notifications },
    "drizzle-orm": { and: (...args) => args, eq: (...args) => args, ne: (...args) => args },
    "./logger": { logger },
    "./apns": { sendApnsToTokensWithResults: async raw => {
      assert.deepEqual(raw, ["raw"]);
      return { attempted: 1, accepted: apnsAccepted ? 1 : 0, failed: apnsAccepted ? 0 : 1, dead: [],
        acceptedTokens: apnsAccepted ? ["raw"] : [] };
    }},
  };
  const source = fs.readFileSync(path.join(__dirname, "expo-push.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const exports = {};
  new Function("exports", "require", "fetch", "setTimeout", js)(exports, name => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  }, async (_, req) => {
    const messages = JSON.parse(req.body);
    sent.push(...messages.map(m => m.to));
    return { ok: true, json: async () => ({ data: messages.map((_, i) => ({ status: "ok", id: String(i) })) }) };
  }, () => {});
  return { exports, sent };
}

test("a paired iPhone receives only APNs when APNs accepted the notification", async () => {
  const h = harness({ apnsAccepted: true });
  await h.exports.sendExpoPushToUser(1, { title: "Message", body: "Hello" });
  assert.deepEqual(h.sent, ["ExpoPushToken[android]"]);
});

test("Expo is still used as fallback when APNs did not accept the notification", async () => {
  const h = harness({ apnsAccepted: false });
  await h.exports.sendExpoPushToUser(1, { title: "Message", body: "Hello" });
  assert.deepEqual(h.sent, ["ExpoPushToken[iphone]", "ExpoPushToken[android]"]);
});

test("logout does not falsely acknowledge a database failure while removing tokens", async () => {
  const h = harness({ deleteFails: true });
  await assert.rejects(h.exports.deleteExpoPushToken(1, "ExpoPushToken[iphone]", "iphone-1"), /database unavailable/);
});
