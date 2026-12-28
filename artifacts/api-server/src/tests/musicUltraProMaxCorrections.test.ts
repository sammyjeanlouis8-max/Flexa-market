/**
 * Static regression guards for Music Ultra Pro Max correction wave (P0/P1).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const music = readFileSync(join(root, "routes/music.ts"), "utf8");
const reports = readFileSync(join(root, "routes/reports.ts"), "utf8");
const migrations = readFileSync(join(root, "lib/migrations.ts"), "utf8");
const streamAccess = readFileSync(join(root, "lib/musicStreamAccess.ts"), "utf8");

describe("music ultra pro max corrections", () => {
  it("exposes listener playlist CRUD under /music/me/playlists", () => {
    assert.match(music, /\/music\/me\/playlists/);
    assert.match(music, /POST.*me\/playlists|router\.post\("\/music\/me\/playlists"/);
    assert.match(music, /reorder/);
    assert.match(migrations, /music_playlists\.is_public|is_public BOOLEAN/);
  });

  it("gates sale track streams when commerce is on (MUSIC-P0-004)", () => {
    assert.match(streamAccess, /MUSIC_STREAM_PURCHASE_REQUIRED/);
    assert.match(streamAccess, /musicListeningIsFree/);
    assert.match(music, /assertCanStreamTrack/);
    assert.match(music, /optionalAuth/);
  });

  it("implements admin music list + stats (MUSIC-P1-008)", () => {
    assert.match(music, /router\.get\("\/admin\/music"/);
    assert.match(music, /router\.get\("\/admin\/music\/stats"/);
  });

  it("wires music_track reports into shared /reports (MUSIC-P0-001)", () => {
    assert.match(reports, /music_track/);
    assert.match(reports, /REPORT_DUPLICATE/);
    assert.match(reports, /Copyright infringement/);
  });

  it("artist uploads stay pending + unverified copyright (MUSIC-P1-006/009)", () => {
    assert.match(music, /'unverified'/);
    assert.match(music, /FALSE, FALSE,/);
    assert.match(music, /router\.post\("\/music\/register"/);
    assert.match(music, /deduped/);
  });

  it("diagnose is admin-only (MUSIC-P1-013)", () => {
    assert.match(music, /router\.get\("\/music\/diagnose", requireAdmin/);
  });

  it("wires impression, history, artist stats, download AuthZ", () => {
    assert.match(music, /router\.post\("\/music\/impression"/);
    assert.match(music, /impressionBuffer\.set/);
    assert.match(music, /router\.get\("\/music\/me\/history"/);
    assert.match(music, /router\.get\("\/music\/artist\/stats"/);
    assert.match(music, /router\.get\("\/music\/artist\/earnings"/);
    assert.match(music, /MUSIC_WITHDRAW_FREE_LAUNCH/);
    assert.match(music, /router\.get\("\/music\/:id\/download"/);
    assert.match(music, /assertCanStreamTrack/);
  });

  it("admin stats daily series reads music_ad_stats", () => {
    assert.match(music, /LEFT JOIN music_ad_stats/);
  });

  it("admin playlist create accepts track_ids", () => {
    assert.match(music, /accepts track_ids on create|track_ids/);
    assert.match(music, /INSERT INTO music_playlist_tracks/);
  });
});

describe("music report moderation", () => {
  it("exposes PATCH admin report status + music_track visibility", () => {
    assert.match(reports, /router\.patch\("\/admin\/reports\/:id"/);
    assert.match(reports, /taken_down/);
    assert.match(reports, /music_track_takedown/);
    assert.match(reports, /targetType=music_track|targetType === "music_track"/);
  });
});
