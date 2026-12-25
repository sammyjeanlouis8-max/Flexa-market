const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const staging = "https://staging.example.test";
const production = "https://flexamarket.com";
const localPath = "file:///tmp/synthetic-qa.jpg";
const putPath = "/api/storage/uploads/put-proxy/synthetic-token";
const mediaPath = "/api/storage/wasabi-image?key=qa%2Fphoto.jpg";
const modules = [
  ["listing", () => import("../lib/uploadMedia.ts").then(m => m.uploadListingImage)],
  ["avatar", () => import("../lib/profileApi.ts").then(m => m.uploadAvatarImage)],
  ["voice", () => import("../lib/mediaUpload.ts").then(m => m.uploadLocalFile)],
];
function fakeNetwork(t, { domain = "staging.example.test", uploadURL = putPath, mediaURL = mediaPath } = {}) {
  const previous = process.env.EXPO_PUBLIC_DOMAIN;
  process.env.EXPO_PUBLIC_DOMAIN = domain;
  const origFetch = globalThis.fetch, origXHR = globalThis.XMLHttpRequest;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", authorization: init?.headers?.Authorization });
    if (String(url) === localPath) return new Response(new Blob(["fake-media"]));
    if (String(url).endsWith("/storage/uploads/request-url")) return Response.json({ uploadURL });
    if (init?.method === "PUT") return Response.json({ url: mediaURL });
    throw new Error("Unexpected mocked request");
  };
  globalThis.XMLHttpRequest = class {
    upload = {};
    headers = {};
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(key, value) { this.headers[key] = value; }
    send() {
      calls.push({ url: this.url, method: this.method, authorization: this.headers.Authorization });
      this.status = 200;
      this.response = { url: mediaURL };
      this.onload();
    }
  };
  t.after(() => {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_DOMAIN;
    else process.env.EXPO_PUBLIC_DOMAIN = previous;
    globalThis.fetch = origFetch;
    if (origXHR === undefined) delete globalThis.XMLHttpRequest;
    else globalThis.XMLHttpRequest = origXHR;
  });
  return calls;
}
for (const [name, load] of modules) {
  test(name + " resolves relative media in staging", async t => {
    const calls = fakeNetwork(t);
    const upload = await load();
    const result = await upload(localPath, { token: "synthetic-qa-token" });
    assert.equal(typeof result === "string" ? result : result.url, staging + mediaPath);
    assert.deepEqual(calls.filter(x => x.authorization).map(x => x.url), [staging + "/api/storage/uploads/request-url", staging + putPath]);
  });
  test(name + " rejects cross-origin authenticated PUT without sending token", async t => {
    const calls = fakeNetwork(t, { uploadURL: production + putPath });
    const upload = await load();
    await assert.rejects(upload(localPath, { token: "synthetic-qa-token" }), /upload|origin/i);
    assert.equal(calls.filter(x => x.method === "PUT").length, 0);
  });
  test(name + " still works on canonical production origin (mocked)", async t => {
    const calls = fakeNetwork(t, { domain: "flexamarket.com", uploadURL: production + putPath });
    const upload = await load();
    const result = await upload(localPath, { token: "synthetic-qa-token" });
    assert.equal(typeof result === "string" ? result : result.url, production + mediaPath);
    assert.equal(calls.find(x => x.method === "PUT").url, production + putPath);
  });
}
test("voice playback uses the existing environment-aware media resolver", () => {
  const s = fs.readFileSync(path.join(__dirname, "../app/chat/[id].tsx"), "utf8");
  assert.match(s, /const absolute = resolveMediaUrl\(uri\)/);
  assert.doesNotMatch(s, /uri\.startsWith\("\/"\) \? `https:\/\/flexamarket\.com/);
});
