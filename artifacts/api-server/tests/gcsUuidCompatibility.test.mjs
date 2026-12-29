import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { test } from "node:test";

const api = createRequire(new URL("../package.json", import.meta.url));
const storage = createRequire(api.resolve("@google-cloud/storage"));
const gaxiosEntry = storage.resolve("gaxios");
const teenyEntry = storage.resolve("teeny-request");

function verifyPatchedUuid(entry) {
  const req = createRequire(entry);
  assert.equal(req("uuid/package.json").version, "11.1.1");
  const uuid = req("uuid");
  assert.match(uuid.v4(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.throws(() => uuid.v5("qa-only", uuid.v5.DNS, new Uint8Array(8), 4), RangeError);
}

async function withLoopback(run) {
  const received = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received.push({ type: req.headers["content-type"], body: Buffer.concat(chunks).toString("utf8") });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
    assert.equal(received.length, 1);
    const { type, body } = received[0];
    const match = /^multipart\/related; boundary=([0-9a-f-]+)$/i.exec(type);
    assert.ok(match, "Expected real SDK-generated multipart boundary");
    assert.match(match[1], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.ok(body.includes(`--${match[1]}\r\n`));
    assert.ok(body.includes(`--${match[1]}--`));
    assert.ok(body.includes("qa-metadata"));
    assert.ok(body.includes("qa-payload"));
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
}

test("GCS gaxios consumer resolves patched UUID and preserves real multipart request", { timeout: 15000 }, async () => {
  verifyPatchedUuid(gaxiosEntry);
  const { Gaxios } = storage("gaxios");
  await withLoopback(async url => {
    const response = await new Gaxios().request({
      url, method: "POST", retry: false, timeout: 5000, noProxy: ["127.0.0.1"],
      multipart: [
        { headers: { "Content-Type": "application/json" }, content: '{"name":"qa-metadata"}' },
        { headers: { "Content-Type": "application/octet-stream" }, content: Readable.from(["qa-payload"]) }
      ]
    });
    assert.equal(response.status, 200);
  });
});

test("GCS teeny-request consumer resolves patched UUID and uploads real multipart stream", { timeout: 15000 }, async () => {
  verifyPatchedUuid(teenyEntry);
  const { teenyRequest } = storage("teeny-request");
  await withLoopback(url => new Promise((resolve, reject) => {
    teenyRequest({
      uri: url, method: "POST", timeout: 5000, headers: {},
      multipart: [
        { "Content-Type": "application/json", body: '{"name":"qa-metadata"}' },
        { "Content-Type": "application/octet-stream", body: Readable.from(["qa-payload"]) }
      ]
    }, (error, response) => {
      if (error) reject(error);
      else {
        try { assert.equal(response.statusCode, 200); resolve(); }
        catch (assertion) { reject(assertion); }
      }
    });
  }));
});
