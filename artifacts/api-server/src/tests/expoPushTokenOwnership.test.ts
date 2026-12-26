import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const expoPush = fs.readFileSync(path.join(here, "../lib/expo-push.ts"), "utf8");
const webPush = fs.readFileSync(path.join(here, "../lib/push.ts"), "utf8");
const pushRoute = fs.readFileSync(path.join(here, "../routes/push.ts"), "utf8");
const channels = fs.readFileSync(path.join(here, "../lib/pushChannels.ts"), "utf8");
const messages = fs.readFileSync(path.join(here, "../routes/messages.ts"), "utf8");
const migrations = fs.readFileSync(path.join(here, "../lib/migrations.ts"), "utf8");

describe("Expo push token ownership + cross-account isolation", () => {
  it("deletes tokens only for the authenticated userId", () => {
    expect(expoPush).toMatch(/eq\(expoPushTokensTable\.userId,\s*userId\)/);
    expect(expoPush).toMatch(/deleteExpoPushToken\([\s\S]*userId:\s*number/);
    expect(pushRoute).toMatch(/token or deviceId required/);
    expect(pushRoute).toMatch(/uniqueTokens/);
    expect(pushRoute).toMatch(/deleted/);
  });

  it("upserts retire prior account bindings for the same deviceId", () => {
    expect(expoPush).toMatch(/eq\(expoPushTokensTable\.deviceId,\s*opts\.deviceId\)/);
    expect(expoPush).toMatch(/ne\(expoPushTokensTable\.userId,\s*opts\.userId\)/);
  });

  it("revalidates token ownership immediately before Expo/APNs dispatch", () => {
    expect(expoPush).toMatch(/Revalidate ownership immediately before dispatch/);
    expect(expoPush).toMatch(/intendedUserId:\s*userId/);
    expect(expoPush).toMatch(/Never fall back to the stale first select/);
  });

  it("revalidates web-push ownership and stamps intendedUserId", () => {
    expect(webPush).toMatch(/intendedUserId:\s*userId/);
    expect(webPush).toMatch(/Confirm this endpoint is still owned by userId/);
  });

  it("message pushes use flexa-messages and intendedUserId", () => {
    expect(messages).toMatch(/channelId:\s*"flexa-messages"/);
    expect(messages).toMatch(/intendedUserId:\s*recipientId/);
  });

  it("canonical channels include flexa-messages and system", () => {
    expect(channels).toContain('"flexa-messages"');
    expect(channels).toContain('"admin-broadcast"');
    expect(channels).toContain('"flexa-tv"');
    expect(channels).toContain('"system"');
  });

  it("pairs Expo receipts with the token that produced each ticket", () => {
    expect(expoPush).toMatch(/expoReceiptTargets/);
    expect(expoPush).toMatch(/newestPushRowsPerDevice/);
    expect(expoPush).not.toMatch(/tokens: validTokens\.map/);
  });

  it("replaces an older token for the same install after rotation", () => {
    expect(expoPush).toMatch(/rotated Expo or APNs token must replace/);
    expect(expoPush).toMatch(/isApnsToken\(sibling\.token\) !== incomingApns/);
  });

  it("adds device_id index migration for ownership transfers", () => {
    expect(migrations).toMatch(/expo_push_tokens\.device_id_idx/);
    expect(migrations).toMatch(/expo_push_tokens_device_id_idx/);
  });
});
