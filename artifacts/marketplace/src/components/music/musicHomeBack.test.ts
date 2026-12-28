import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("Flexa Music Pro Max 2027 redesign (web)", () => {
  it("MusicHome exposes Back to Market and Search", () => {
    const home = read("components/music/MusicHome.tsx");
    assert.match(home, /data-testid="music-back"/);
    assert.match(home, /ArrowLeft/);
    assert.match(home, /setLocation\("\/"\)/);
    assert.match(home, /data-testid="music-open-search"/);
    assert.match(home, /MusicProMaxDashboard/);
  });

  it("music theme tokens match charcoal / Flexa green Pro Max 2027", () => {
    const theme = read("lib/musicTheme.ts");
    assert.match(theme, /#0B0B0F/);
    assert.match(theme, /#159A68/);
    assert.match(theme, /#1ED760/);
    assert.match(theme, /#18181F/);
    assert.match(theme, /emerald:\s*"#159A68"/);
  });

  it("CSS shell uses Pro Max charcoal/green tokens", () => {
    const css = read("index.css");
    assert.match(css, /--music-charcoal:\s*#0B0B0F/);
    assert.match(css, /--music-emerald:\s*#159A68/);
    assert.match(css, /--music-green-bright:\s*#1ED760/);
    assert.match(css, /music-full-player-backdrop/);
  });

  it("Pro Max dashboard + dock use single musicStore engine", () => {
    const dash = read("components/music/MusicProMaxDashboard.tsx");
    const dock = read("components/music/MusicDockPlayer.tsx");
    assert.match(dash, /music-pro-max-dashboard/);
    assert.doesNotMatch(dash, /Upgrade to Premium|Flexa Music Pro|Premium subscriptions/);
    assert.match(dock, /music-dock-player/);
    assert.match(dock, /musicTogglePlay|musicSeek|musicCycleRepeat/);
    assert.match(dock, /from "@\/lib\/musicStore"/);
  });

  it("Now Playing + mini/global players use Flexa green accent", () => {
    const page = read("pages/FlexaMusic.tsx");
    const global = read("components/GlobalMusicPlayer.tsx");
    assert.match(page, /const accent = "#1ED760"/);
    assert.match(page, /music-full-player-backdrop/);
    assert.match(page, /music-pro-max-2027\.css/);
    assert.match(global, /const accent = "#1ED760"/);
  });
});
