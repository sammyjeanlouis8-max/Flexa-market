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

  it("gates sale track streams (MUSIC-P0-004)", () => {
    assert.match(streamAccess, /MUSIC_STREAM_PURCHASE_REQUIRED/);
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
    assert.match(music, /lyrics\?\.trim\(\) \|\| null\)\}, FALSE, FALSE,/);
  });

  it("diagnose is admin-only (MUSIC-P1-013)", () => {
    assert.match(music, /router\.get\("\/music\/diagnose", requireAdmin/);
  });
});
