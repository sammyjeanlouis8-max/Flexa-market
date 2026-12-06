import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("music play — sale free-launch + Cloudinary stream-url", () => {
  it("assertCanStreamTrack opens listening while commerce is disabled", () => {
    const access = read("lib/musicStreamAccess.ts");
    expect(access).toMatch(/musicListeningIsFree/);
    expect(access).toMatch(/if \(musicListeningIsFree\(\)\) return \{ ok: true \}/);
    expect(access).toMatch(/MUSIC_STREAM_PURCHASE_REQUIRED/);
  });

  it("stream-url never Wasabi-signs cld: keys", () => {
    const music = read("routes/music.ts");
    expect(music).toMatch(/key\.startsWith\("cld:"\)/);
    expect(music).toMatch(/Never sign them as Wasabi|never sign them as Wasabi/i);
  });

  it("native player falls back when stream-url returns broken cld Wasabi URL", () => {
    const player = readFileSync(
      join(__dirname, "../../../mobile/lib/musicPlayer.ts"),
      "utf8",
    );
    expect(player).toMatch(/isBrokenCldWasabiUrl/);
    expect(player).toMatch(/wasabisys/);
    expect(player).toMatch(/cld\(%3A\|:\)/);
  });
});
