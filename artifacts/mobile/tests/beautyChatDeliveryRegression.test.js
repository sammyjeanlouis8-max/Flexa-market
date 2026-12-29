"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const mobile = path.resolve(__dirname, "..");
const root = path.resolve(mobile, "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
function section(code, start, end) {
  const a = code.indexOf(start);
  const b = code.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `Missing handler ${start}`);
  return code.slice(a, b);
}
const nativeSource = read("artifacts/mobile/app/chat/[id].tsx");
const webSource = read("artifacts/marketplace/src/pages/messages/MessageThread.tsx");
const apiSource = read("artifacts/api-server/src/routes/beauty.ts");
const messageSource = read("artifacts/api-server/src/routes/messages.ts");
function nativeHarness({ seed = async () => {}, send } = {}) {
  let draft = "Hello barber", list = [], busy = false, alerts = 0;
  const attempts = [];
  const ctx = {
    token: "test-token", user: { id: 11, name: "QA customer" }, convId: 12,
    restricted: false, draft, sending: false, textSendLock: { current: false },
    replyTo: null, userScrolledUp: { current: true },
    setDraft: (v) => { draft = typeof v === "function" ? v(draft) : v; },
    setReplyTo() {}, setStickToBottom() {}, emitStopTyping() {},
    setMessages: (v) => { list = v(list); }, setSending: (v) => { busy = v; },
    ensureBeautySelectedModelCard: seed,
    sendMessage: async (id, body) => {
      attempts.push({ id, body });
      if (send) await send();
      return { id: 100, clientMessageId: body.clientMessageId, content: body.content };
    },
    applyRestrictionError: () => false, Alert: { alert: () => { alerts++; } },
  };
  // Execute the actual shared iOS/Android send handler, not a rewritten replica.
  const handler = section(nativeSource, "  const onSend = async () => {", "  const clearRecordingUi")
    .replace("const optimistic: ChatMessage", "const optimistic");
  const run = vm.runInNewContext(`${handler}\nonSend`, ctx);
  return { run, attempts, ctx, get draft() { return draft; }, get list() { return list; }, get busy() { return busy; }, get alerts() { return alerts; }, type: (v) => { draft = v; } };
}
function webHarness({ online = true, save = async (v) => v, fail = false } = {}) {
  let draft = "Hello barber", pending = [], id = 0;
  const attempts = [], queued = [], inFlight = new Set();
  const ctx = {
    text: draft, isRestricted: false, textEnqueueLockRef: { current: false },
    inFlightSendIdsRef: { current: inFlight }, navigator: { onLine: online },
    promoDraft: null, convId: 12, newClientMessageId: () => `qa-${++id}`,
    setText: (v) => { draft = typeof v === "function" ? v(draft) : v; },
    setShowEmojiPanel() {}, clearPromoChatDraft() {}, setPromoDraft() {},
    savePendingMessage: async (v) => { queued.push(v); return save(v); },
    setPendingTexts: (v) => { pending = v(pending); },
    setTimeout() {}, scrollToBottom() {}, updatePendingMessage: async () => {},
    doSend: (body, callbacks) => { attempts.push(body); if (fail) callbacks.onFail("Network error"); else callbacks.onSuccess(); },
    clearPendingByClientId: (v) => { inFlight.delete(v); pending = pending.filter((p) => p.id !== v); },
  };
  const handler = section(webSource, "  const sendText = async () => {", "  const stopRecordingTimer");
  const run = vm.runInNewContext(`${handler}\nsendText`, ctx);
  return { run, attempts, queued, inFlight, ctx, get draft() { return draft; }, get pending() { return pending; }, type: (v) => { draft = v; } };
}

test("iOS/Android: rapid second tap while the Beauty card loads sends one text", async () => {
  const seed = deferred();
  const h = nativeHarness({ seed: () => seed.promise });
  const first = h.run();
  const second = h.run();
  assert.equal(h.busy, true);
  seed.resolve();
  await Promise.all([first, second]);
  assert.equal(h.attempts.length, 1);
  assert.equal(h.attempts[0].id, 12);
  assert.equal(h.list.length, 1);
  assert.equal(h.busy, false);
  assert.equal(h.ctx.textSendLock.current, false);
});

test("iOS/Android: a failed optional Beauty card does not prevent text send", async () => {
  const h = nativeHarness({ seed: async () => { throw new Error("Card unavailable"); } });
  await h.run();
  assert.equal(h.attempts.length, 1);
  assert.equal(h.alerts, 0);
});

test("iOS/Android: failed send restores its text and preserves the next draft", async () => {
  const request = deferred();
  const h = nativeHarness({ send: () => request.promise });
  const first = h.run();
  await Promise.resolve(); await Promise.resolve();
  h.type("Next message");
  request.reject(new Error("Network error"));
  await first;
  assert.equal(h.draft, "Hello barber\nNext message");
  assert.equal(h.alerts, 1);
  assert.equal(h.list.length, 0);
  assert.equal(h.ctx.textSendLock.current, false);
});

test("Web: reserve in-flight ID before persistence and dedupe Enter + click", async () => {
  const db = deferred();
  const h = webHarness({ save: async (v) => { await db.promise; return v; } });
  const first = h.run();
  assert.equal(h.inFlight.has("qa-1"), true);
  const second = h.run();
  db.resolve();
  await Promise.all([first, second]);
  assert.equal(h.queued.length, 1);
  assert.equal(h.attempts.length, 1);
  assert.equal(h.inFlight.size, 0);
  assert.equal(h.ctx.textEnqueueLockRef.current, false);
});

test("Web: offline text is queued, not sent, and is eligible for reconnect flush", async () => {
  const h = webHarness({ online: false });
  await h.run();
  assert.equal(h.pending.length, 1);
  assert.equal(h.attempts.length, 0);
  assert.equal(h.inFlight.size, 0);
});

test("Web: offline storage failure restores the unsent draft", async () => {
  const h = webHarness({ online: false, save: async () => { throw new Error("Storage disabled"); } });
  await h.run();
  assert.equal(h.draft, "Hello barber");
  assert.equal(h.inFlight.size, 0);
});

test("Web: live-send failure with unavailable storage restores unsent text", async () => {
  const h = webHarness({ fail: true, save: async () => { throw new Error("Storage disabled"); } });
  await h.run();
  assert.equal(h.draft, "Hello barber");
  assert.equal(h.inFlight.size, 0);
});

test("API: Beauty conversation checks both block directions before any insert", async () => {
  const route = section(apiSource, 'router.post("/beauty/conversations"', '/* ─── REPORTS');
  const guard = section(route, "  const blocked = await db.execute", "  const appointmentId");
  assert.ok(route.indexOf(guard) < route.indexOf("db.transaction"));
  assert.ok(route.indexOf("tx.insert(conversationsTable)") > route.indexOf(guard));
  assert.ok(route.indexOf(guard) < route.indexOf("db.insert(messagesTable)"));
  for (const blocked of [true, false]) {
    let status = 0, payload, continued = false, bindings;
    const res = { status: (n) => { status = n; return res; }, json: (v) => { payload = v; } };
    const ctx = { req: { userId: 11 }, sellerId: 22, res,
      sql: (strings, ...values) => { bindings = values; return strings.join("?"); },
      db: { execute: async () => ({ rows: blocked ? [{ one: 1 }] : [] }) },
      continueRoute: () => { continued = true; } };
    await vm.runInNewContext(`(async () => { ${guard.replaceAll("req.userId!", "req.userId")}\ncontinueRoute(); })()`, ctx);
    assert.deepEqual(bindings, [11, 22, 22, 11]);
    assert.equal(continued, !blocked);
    assert.equal(status, blocked ? 403 : 0);
    if (blocked) assert.equal(payload.error, "Messaging unavailable");
  }
});

test("API: regular message route validates participant, identity and block before insert; retains Beauty push channel", () => {
  const route = section(messageSource, 'router.post("/conversations/:id/messages"', '\nexport default router');
  const insert = route.indexOf("db.insert(messagesTable)");
  assert.ok(insert > 0);
  for (const marker of ["conv.buyerId !== req.userId", "FROM user_blocks", "evaluateCustomerHomeServiceAccess", "SendMessageBody.safeParse"]) {
    assert.ok(route.indexOf(marker) >= 0 && route.indexOf(marker) < insert, marker);
  }
  assert.match(route, /sendExpoPushToUser\(recipientId/);
  assert.match(route, /BEAUTY_SOURCE_LABEL/);
  assert.match(route, /intendedUserId: recipientId/);
});


test("API: simultaneous Beauty conversation opens reuse one ID", async () => {
  const route = section(apiSource, 'router.post("/beauty/conversations"', '/* ─── REPORTS');
  const create = section(route, "  const { conversationId, createdConversation } = await db.transaction", "  const [otherUser]");
  assert.ok(create.indexOf("pg_advisory_xact_lock") < create.indexOf("tx.select()"));
  let tail = Promise.resolve(), inserts = 0, row;
  const lockKeys = [];
  const db = { transaction: async (fn) => {
    let unlock = () => {};
    const tx = {
      execute: async (key) => {
        lockKeys.push(key);
        const next = deferred();
        const previous = tail;
        tail = next.promise;
        unlock = next.resolve;
        await previous;
      },
      select: () => ({ from: () => ({ where: () => ({ limit: async () => {
        // Yield to expose a check-then-insert race if the lock is removed.
        await Promise.resolve();
        return row ? [row] : [];
      } }) }) }),
      insert: () => ({ values: () => ({ returning: async () => {
        inserts++;
        row = { id: 500 + inserts };
        return [row];
      } }) }),
    };
    try { return await fn(tx); } finally { unlock(); }
  } };
  const ctx = { db, businessId: 44, sellerId: 22, req: { userId: 11 },
    conversationsTable: {}, eq: () => true, and: () => true,
    sql: (_strings, value) => value };
  const open = vm.runInNewContext(`(async () => { ${create.replaceAll("req.userId!", "req.userId")}\nreturn { conversationId, createdConversation }; })`, ctx);
  const results = await Promise.all([open(), open()]);
  assert.equal(inserts, 1);
  assert.equal(results[0].conversationId, results[1].conversationId);
  assert.equal(results.filter((r) => r.createdConversation).length, 1);
  assert.deepEqual(lockKeys, ["beauty-chat-44-11-22", "beauty-chat-44-11-22"]);
});
