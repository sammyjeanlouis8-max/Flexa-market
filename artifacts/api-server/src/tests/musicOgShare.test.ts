import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("Flexa Music share Open Graph", () => {
  it("OG music route resolves Wasabi cover_storage_key + uploader display artist", () => {
    const og = read("routes/og.ts");
    expect(og).toMatch(/cover_storage_key/);
    expect(og).toMatch(/uploader_name/);
    expect(og).toMatch(/wasabi-image\?key=/);
    expect(og).toMatch(/displayArtist/);
    expect(og).not.toMatch(
      /SELECT id, title, artist, cover_url, play_count\s+FROM music_tracks/,
    );
  });

  it("web + native share the /api/og/music/:id card URL (not SPA index)", () => {
    const store = readFileSync(
      join(__dirname, "../../../marketplace/src/lib/musicStore.ts"),
      "utf8",
    );
    expect(store).toMatch(/\/api\/og\/music\/\$\{trackId\}|\/api\/og\/music\/\$\{/);
    expect(store).not.toMatch(/return `\$\{origin\}\/music\/play\/\$\{trackId\}`/);

    const mobile = readFileSync(
      join(__dirname, "../../../mobile/app/music/now-playing.tsx"),
      "utf8",
    );
    expect(mobile).toMatch(/\/api\/og\/music\/\$\{track\.id\}/);

    const flexa = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/FlexaMusic.tsx"),
      "utf8",
    );
    expect(flexa).toMatch(/musicShareUrl\(track\.id\)/);
  });

  it("nginx music locations Vary User-Agent so CDN cannot mix SPA vs OG HTML", () => {
    const nginx = readFileSync(
      join(__dirname, "../../../marketplace/nginx.seo.conf"),
      "utf8",
    );
    expect(nginx).toMatch(/location ~ \^\/music\/play\//);
    expect(nginx).toMatch(/location = \/music/);
    expect(nginx).toMatch(/api\/og\/music\/\$track_id/);
    expect(nginx).toMatch(/api\/og\/music\/\$arg_track/);
    expect(nginx).toMatch(/Vary "User-Agent"/);
  });

  it("public music landing opens native app or App Store / Play Store", () => {
    const helper = readFileSync(
      join(__dirname, "../../../marketplace/src/lib/openNativeApp.ts"),
      "utf8",
    );
    expect(helper).toMatch(/FLEXA_APP_SCHEME\s*=\s*"flexamarket"/);
    expect(helper).toMatch(/music\/play\/\$\{/);
    expect(helper).toMatch(/id6754947270/);
    expect(helper).toMatch(/com\.flexamarket\.app/);
    expect(helper).toMatch(/intent:\/\//);

    const landing = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/MusicPublicPlayer.tsx"),
      "utf8",
    );
    expect(landing).toMatch(/openMusicInNativeApp/);
    expect(landing).toMatch(/Telechaje sou App Store/);
    expect(landing).toMatch(/Telechaje sou Google Play/);
  });
});
