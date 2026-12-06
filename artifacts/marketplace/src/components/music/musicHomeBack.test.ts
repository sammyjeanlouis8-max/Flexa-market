import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("Flexa Music Pro Max redesign (web)", () => {
  it("MusicHome exposes Back to Market and Search", () => {
    const home = read("components/music/MusicHome.tsx");
    assert.match(home, /data-testid="music-back"/);
    assert.match(home, /ArrowLeft/);
    assert.match(home, /setLocation\("\/"\)/);
    assert.match(home, /data-testid="music-open-search"/);
  });

  it("music theme tokens match charcoal / Flexa orange Pro Max", () => {
    const theme = read("lib/musicTheme.ts");
    assert.match(theme, /#0B0B0F/);
    assert.match(theme, /#FF7900/);
    assert.match(theme, /#18181F/);
    assert.match(theme, /emerald:\s*"#FF7900"/);
  });

  it("CSS shell uses Pro Max charcoal/orange tokens", () => {
    const css = read("index.css");
    assert.match(css, /--music-charcoal:\s*#0B0B0F/);
    assert.match(css, /--music-emerald:\s*#FF7900/);
    assert.match(css, /--music-orange:\s*#FF7900/);
    assert.match(css, /music-full-player-backdrop/);
  });

  it("Now Playing + mini/global players use orange accent not forest emerald", () => {
    const page = read("pages/FlexaMusic.tsx");
    const global = read("components/GlobalMusicPlayer.tsx");
    assert.match(page, /const accent = "#FF7900"/);
    assert.match(page, /music-full-player-backdrop/);
    assert.doesNotMatch(page, /#159A68|#0B3022|#0F3D2C/);
    assert.match(global, /const accent = "#FF7900"/);
    assert.doesNotMatch(global, /#159A68|#0B3022/);
  });
});
