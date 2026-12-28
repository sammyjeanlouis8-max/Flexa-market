import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { once } from "node:events";
import express from "express";
import { musicEnabled, adminMusicGate, isMusicKey } from "../lib/musicFeature";
import { generateToken } from "../lib/auth";
import { requireAdmin } from "../middlewares/auth";
import { readFileSync } from "node:fs";

afterEach(() => vi.unstubAllEnvs());

describe("Music suspension", () => {
  // Keep cold transformation of the full API out of the HTTP timeout.
  let app: typeof import("../app").default;
  beforeAll(async () => {
    vi.stubEnv("FLEXA_MUSIC_ENABLED", "false");
    try {
      app = (await import("../app")).default;
    } finally {
      vi.unstubAllEnvs();
    }
  }, 120000);

  it.each([undefined, "", "1", "yes", "TRUE", " true ", "false", "true"])(
    "strict server grant %s",
    (value) => {
      vi.stubEnv("FLEXA_MUSIC_ENABLED", value);
      expect(musicEnabled()).toBe(value === "true");
    },
  );

  it("does not bulk-reactivate inactive tracks at startup", () => {
    const migrations = readFileSync(new URL("../lib/migrations.ts", import.meta.url), "utf8");
    expect(migrations).not.toMatch(/UPDATE\s+music_tracks\s+SET\s+is_active\s*=\s*TRUE/i);
  });

  it("distinguishes shared media and Music objects", () => {
    expect(isMusicKey("music/audio/track.mp3")).toBe(true);
    expect(isMusicKey("uploads/../music/audio/track.mp3")).toBe(true);
    expect(isMusicKey("uploads/videos/promo.mp4")).toBe(false);
    expect(isMusicKey("uploads/audio/voice.m4a")).toBe(false);
  });

  it("does not mint direct or presigned Music links while disabled", async () => {
    vi.stubEnv("FLEXA_MUSIC_ENABLED", "false");
    const music = await import("../lib/wasabi");
    const storage = await import("../lib/s3");
    const key = "music/audio/demo.mp3";
    expect(music.getPublicUrl("uploads/videos/promo.mp4")).toContain(
      "uploads/videos/promo.mp4",
    );
    expect(music.getPublicUrl("verification/document.pdf")).toContain(
      "verification/document.pdf",
    );
    expect(() => music.getPublicUrl(key)).toThrow("MUSIC_TEMPORARILY_DISABLED");
    await expect(music.getSignedStreamUrl(key)).rejects.toThrow(
      "MUSIC_TEMPORARILY_DISABLED",
    );
    await expect(storage.getWasabiPresignedUrl(key)).rejects.toThrow(
      "MUSIC_TEMPORARILY_DISABLED",
    );
  });

  it("blocks direct HTTP requests before handlers and leaves unrelated routes reachable", async () => {
    vi.stubEnv("FLEXA_MUSIC_ENABLED", "false");
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
      for (const [method, path] of [
        ["GET", "music"],
        ["GET", "MUSIC/stream/music/audio/a.mp3"],
        ["GET", "music/stream-url/1"],
        ["GET", "music/artist/1"],
        ["GET", "music/playlists"],
        ["GET", "og/music/8"],
        ["POST", "music/upload-signature"],
        ["POST", "music/impression"],
        ["DELETE", "music/comments/8"],
        ["GET", "storage/video-stream?key=music%2Faudio%2Fa.mp3"],
        ["GET", "storage/wasabi-image?key=music/audio/a.mp3"],
        ["GET", "storage/video-poster?key=music/audio/a.mp3"],
        ["GET", "boost/random-video?requireAudio=1"],
      ]) {
        const response = await fetch(base + "/api/" + path, {
          method,
          headers: { Range: "bytes=0-1" },
        });
        expect(response.status, path).toBe(503);
        expect(await response.json()).toMatchObject({
          code: "MUSIC_TEMPORARILY_DISABLED",
        });
      }
      for (const path of [
        "/music",
        "/music/play/7",
        "/music/upload",
        "/music/licensing-agreement",
        "/music/earnings",
        "/music/sponsored-ads",
      ]) {
        const response = await fetch(base + path, { redirect: "manual" });
        expect(response.headers.get("location")).toBe("/");
      }
      expect((await fetch(base + "/api/admin/music")).status).toBe(401);
      for (const source of ["invalid", "a".repeat(40)]) {
        vi.stubEnv("SOURCE_COMMIT_HASH", source);
        const version = await fetch(base + "/api/version");
        expect(version.status).toBe(200);
        expect(version.headers.get("cache-control")).toBe("no-store");
        expect(await version.json()).toMatchObject({ commit: source === "invalid" ? "unknown" : source });
      }
      expect(await (await fetch(base + "/api/features/music")).json()).toEqual({
        FLEXA_MUSIC_ENABLED: false,
      });
      vi.stubEnv("FLEXA_MUSIC_ENABLED", "true");
      expect((await fetch(base + "/api/music/library")).status).toBe(401);
    } finally {
      server.close();
    }
  }, 30000);

  it("retains read access after authorization but never dispatches writes", async () => {
    vi.stubEnv("FLEXA_MUSIC_ENABLED", "false");
    const headers = { Authorization: "Bearer " + generateToken(81) };
    let role = "user";
    const app = express();
    const records = ["track", "playlist", "earnings"];
    // Simulate the already loaded user from the profile middleware. Run real
    // token verification, role and suspension checks without modifying accounts.
    app.use((req, _res, next) => {
      req.userId = 81;
      req.user = {
        id: 81,
        role,
        isAdmin: role === "moderator",
      } as NonNullable<typeof req.user>;
      next();
    });
    app.use("/admin/music", adminMusicGate, requireAdmin, (req, res) => {
      if (req.method !== "GET") records.pop();
      res.json(records);
    });
    const server = app.listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const url =
        "http://127.0.0.1:" +
        (server.address() as AddressInfo).port +
        "/admin/music";
      for (role of ["user", "support", "moderator"]) {
        expect((await fetch(url + "/stats", { headers })).status).toBe(403);
      }
      for (role of ["admin", "superadmin"]) {
        for (const path of [
          "",
          "/stats",
          "/artists",
          "/playlists",
          "/1/copyright-disputes",
        ]) {
          expect((await fetch(url + path, { headers })).status).toBe(200);
        }
      }
      for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
        expect((await fetch(url + "/1", { method, headers })).status).toBe(503);
      }
      expect(await (await fetch(url + "/stats", { headers })).json()).toEqual([
        "track",
        "playlist",
        "earnings",
      ]);
    } finally {
      server.close();
    }
  });

  it("removes public navigation, shields native screens and keeps non-Music hosts", () => {
    const source = (file: string) =>
      readFileSync(new URL("../../../" + file, import.meta.url), "utf8");
    for (const file of [
      "mobile/components/shell/AppDrawer",
      "marketplace/src/components/Layout",
      "marketplace/src/components/CommandPalette",
      "marketplace/src/components/PremiumSideMenu",
    ]) {
      expect(source(file + ".tsx")).toMatch(/showMusic \? .*href: "\/music"/);
    }
    expect(source("mobile/app/_layout.tsx")).toMatch(
      /Stack.Protected guard=\{enabled\}[\s\S]*music\/play\/\[id\][\s\S]*<\/Stack.Protected>/,
    );
    expect(source("mobile/app/(tabs)/_layout.tsx")).toContain(
      "Tabs.Protected guard={enabled}",
    );
    expect(source("marketplace/src/App.tsx")).toContain(
      "<GlobalBroadcastPlayer />",
    );
  });
});
