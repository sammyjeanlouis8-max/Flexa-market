// Exact artifact approved by the signed-bundle verification step:
// https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/51674606593
// Do not treat an arbitrary EAS upload, fingerprint-only row, or caller-supplied hash as evidence.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

export const BUILD_95 = Object.freeze({
  runtime: "9ad93dd9fe0b7d0d753ef868fd17981e465eedc1",
  sha256: "bd031b9d9f0736790c4388742c9fb63f67f79ea7331ec551c61fa98af1d6ea91",
  signer: "01:09:46:B1:45:C9:EF:C5:A6:11:48:5A:91:30:98:92:72:1B:2F:67:16:D3:6F:14:87:9E:EB:0D:79:68:83:57",
  versionCode: "95",
});
const BUNDLETOOL = "https://github.com/google/bundletool/releases/download/1.18.2/bundletool-all-1.18.2.jar";
const BUNDLETOOL_SHA256 = "378b5434cd1378bef6b2bc527b8c7f0ff2584b273830335bce54d6d0813c8584";

export function validateLocalBuildMetadata(build, buildId, fingerprint) {
  assert.match(buildId ?? "", /^[a-f0-9-]{36}$/i, "Configure the protected OTA_ANDROID_LOCAL_BUILD_ID secret");
  assert.equal(fingerprint, BUILD_95.runtime, "Source native fingerprint does not match the approved Android AAB");
  assert.equal(build?.id, buildId, "Unexpected Expo build");
  assert.equal(build.status, "FINISHED", "Local build not finished");
  assert.equal(build.platform, "ANDROID", "Local build has wrong platform");
  assert.equal(build.fingerprint?.hash, BUILD_95.runtime, "Expo local build fingerprint mismatch");
  const runtime = build.runtime?.version ?? build.runtimeVersion;
  const channel = build.updateChannel?.name ?? build.channel;
  if (runtime != null) assert.equal(runtime, BUILD_95.runtime, "Conflicting Expo runtime metadata");
  if (channel != null) assert.equal(channel, "production", "Conflicting Expo channel metadata");
  const link = build.artifacts?.applicationArchiveUrl ?? build.artifacts?.buildUrl;
  assert.ok(typeof link === "string" && link, "Missing Android archive");
  checkedUrl(link, "artifact");
  return link;
}

export function checkedUrl(value, kind) {
  let url;
  try { url = new URL(value); } catch { throw Error("Invalid download URL"); }
  const h = url.hostname.toLowerCase();
  assert.ok(url.protocol === "https:" && !url.username && !url.password && (!url.port || url.port === "443"), "Unsafe download URL");
  const permitted = kind === "artifact"
    ? h === "expo.dev" || h.endsWith(".expo.dev") || h === "eascdn.net" || h.endsWith(".eascdn.net") || h === "storage.googleapis.com" || h.endsWith(".storage.googleapis.com")
    : h === "github.com" || h.endsWith(".githubusercontent.com");
  assert.ok(permitted, "Unapproved download host");
  return url;
}

async function download(url, dest, kind, maxBytes) {
  let current = checkedUrl(url, kind);
  for (let redirects = 0; redirects < 6; redirects += 1) {
    const response = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(180000) });
    if ([301,302,303,307,308].includes(response.status)) {
      const next = response.headers.get("location");
      assert.ok(next, "Missing download redirect");
      await response.body?.cancel();
      current = checkedUrl(new URL(next, current).href, kind);
      continue;
    }
    assert.ok(response.ok && response.body, "Archive download failed");
    let bytes = 0;
    const limiter = new Transform({
      transform(chunk, _, cb) {
        bytes += chunk.length;
        if (bytes > maxBytes) return cb(Error("Archive exceeds size limit"));
        cb(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), limiter, createWriteStream(dest, { flags: "wx", mode: 0o600 }));
    return;
  }
  throw Error("Too many archive redirects");
}

async function sha256(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

function run(command, argv, cwd) {
  const p = spawnSync(command, argv, { cwd, encoding: "utf8", maxBuffer: 8 * 1024 * 1024,
    timeout: 180000, env: { ...process.env, LC_ALL: "C", LANG: "C" } });
  if (p.status !== 0) throw Error("Verification command failed: " + command);
  return p.stdout ?? "";
}

export async function verifyLocalAndroidBuild({buildId, fingerprint, mobileDir}) {
  assert.match(buildId ?? "", /^[a-f0-9-]{36}$/i, "Configure the protected OTA_ANDROID_LOCAL_BUILD_ID secret");
  assert.equal(fingerprint, BUILD_95.runtime, "No approved local AAB for this runtime");
  const build = JSON.parse(run("npx", ["--yes", "eas-cli@28.5.0", "build:view", buildId, "--json"], mobileDir));
  const url = validateLocalBuildMetadata(build, buildId, fingerprint);
  const dir = await mkdtemp(path.join(tmpdir(), "flexa-aab-proof-"));
  try {
    const aab = path.join(dir, "Flexa-Market.aab");
    const jar = path.join(dir, "bundletool.jar");
    await download(url, aab, "artifact", 512 * 1024 * 1024);
    assert.equal(await sha256(aab), BUILD_95.sha256, "Signed AAB differs from the qualified artifact");
    const sign = run("jarsigner", ["-verify", aab], dir);
    assert.match(sign, /jar verified[.]/i, "AAB signature not verified");
    const cert = run("keytool", ["-printcert", "-jarfile", aab], dir);
    const fingerprints = [...cert.matchAll(/SHA256:\s*([0-9A-F:]{95})/gi)].map(m => m[1].toUpperCase());
    assert.deepEqual(fingerprints, [BUILD_95.signer], "Unexpected AAB signing certificate");
    await download(BUNDLETOOL, jar, "tool", 64 * 1024 * 1024);
    assert.equal(await sha256(jar), BUNDLETOOL_SHA256, "Bundletool integrity failure");
    run("java", ["-jar", jar, "validate", "--bundle=" + aab], dir);
    await writeFile(path.join(dir, "android-fingerprint.txt"), fingerprint, { mode: 0o600 });
    run("javac", ["-cp", jar, "-d", dir, path.join(mobileDir, "scripts", "VerifyBundle.java")], dir);
    run("java", ["-cp", jar + path.delimiter + dir, "VerifyBundle", aab, dir, BUILD_95.versionCode], dir);
    const headers = JSON.parse(await readFile(path.join(dir, "verified-expo-headers.json"), "utf8"));
    assert.equal(headers["expo-channel-name"], "production", "Actual signed AAB channel is not production");
    console.log("Verified exact Android 95 AAB digest, signer, package, Firebase config, runtime and production channel.");
    return { id: "verified-local-android-95", platform: "ANDROID", runtimeVersion: fingerprint,
      channel: "production", status: "FINISHED", appBuildVersion: BUILD_95.versionCode };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
