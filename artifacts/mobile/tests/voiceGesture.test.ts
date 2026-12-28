import assert from "node:assert/strict";
import test from "node:test";
import { createVoiceSession, formatVoiceDuration, nextVoiceNote, resolveVoiceDrag } from "../lib/voiceGesture.ts";

function harness(opts: { startDelay?: Promise<void>; ready?: boolean; pausable?: boolean } = {}) {
  let clock = 0;
  let startedAt = 0;
  const log: string[] = [];
  const session = createVoiceSession({
    now: () => clock,
    prepare: async () => opts.ready ?? true,
    start: async () => {
      await opts.startDelay;
      startedAt = clock;
      log.push("start");
    },
    stop: async () => {
      log.push("stop");
      return { uri: "file://a.m4a", durationMs: clock - startedAt };
    },
    cancel: async () => void log.push("cancel"),
    pause: async () => opts.pausable ?? true,
    resume: async () => true,
    onState: () => {},
    onSend: () => void log.push("send"),
    onPreview: () => void log.push("preview"),
    onTooShort: () => void log.push("hint"),
    onError: () => void log.push("error"),
  });
  return { session, log, tick: (ms: number) => (clock += ms) };
}

test("hold and release sends the voice note", async () => {
  const h = harness();
  await h.session.press();
  assert.equal(h.session.state, "holding");
  h.tick(2000);
  await h.session.release();
  assert.deepEqual(h.log, ["start", "stop", "send"]);
  assert.equal(h.session.state, "idle");
});

test("a tap shows the hint and sends nothing", async () => {
  const h = harness();
  await h.session.press();
  h.tick(200);
  await h.session.release();
  assert.deepEqual(h.log, ["start", "cancel", "hint"]);
});

test("release while the microphone is starting leaves no recording", async () => {
  let go!: () => void;
  const h = harness({ startDelay: new Promise<void>((r) => (go = r)) });
  const pressing = h.session.press();
  await Promise.resolve();
  await h.session.release();
  go();
  await pressing;
  assert.equal(h.session.state, "idle");
  assert.ok(!h.log.includes("send"));
});

test("locked recording survives release, pauses and sends", async () => {
  const h = harness();
  await h.session.press();
  h.session.lock();
  await h.session.release();
  assert.equal(h.session.state, "locked");
  h.tick(1500);
  await h.session.togglePause();
  assert.equal(h.session.state, "paused");
  await h.session.togglePause();
  assert.equal(h.session.state, "locked");
  await h.session.send();
  assert.deepEqual(h.log, ["start", "stop", "send"]);
});

test("cancel, interruption and unsupported pause", async () => {
  const a = harness();
  await a.session.press();
  a.tick(1500);
  await a.session.cancel();
  assert.deepEqual(a.log, ["start", "cancel"]);

  const b = harness();
  await b.session.press({ locked: true });
  b.tick(1500);
  await b.session.interrupt();
  assert.deepEqual(b.log, ["start", "stop", "preview"]);

  const c = harness({ pausable: false });
  await c.session.press({ locked: true });
  c.tick(1500);
  await c.session.togglePause();
  assert.deepEqual(c.log, ["start", "stop", "preview"]);
});

test("missing permission never starts recording", async () => {
  const h = harness({ ready: false });
  await h.session.press();
  assert.equal(h.session.state, "idle");
  assert.deepEqual(h.log, []);
});

test("drag resolves cancel left and lock up", () => {
  assert.equal(resolveVoiceDrag(-50, 0).action, "none");
  assert.equal(resolveVoiceDrag(-120, -10).action, "cancel");
  assert.equal(resolveVoiceDrag(-10, -90).action, "lock");
  assert.equal(resolveVoiceDrag(80, 80).action, "none");
});

test("consecutive voice notes from one sender chain", () => {
  const row = (id: number, senderId: number, messageType = "audio") => ({ id, senderId, messageType, mediaUrl: "u" });
  assert.equal(nextVoiceNote([row(1, 2), row(2, 2)], 1)?.id, 2);
  assert.equal(nextVoiceNote([row(1, 2), row(2, 3)], 1), null);
  assert.equal(nextVoiceNote([row(1, 2), row(2, 2, "text")], 1), null);
  assert.equal(formatVoiceDuration(65_000), "1:05");
});
