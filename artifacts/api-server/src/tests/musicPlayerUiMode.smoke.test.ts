import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "../../..");

describe("Flexa Music 4-state player contracts", () => {
  it("mobile engine exposes shared uiMode without a second audio sound", () => {
    const player = readFileSync(join(root, "mobile/lib/musicPlayer.ts"), "utf8");
    expect(player).toMatch(/export type MusicUiMode = "full" \| "mini" \| "floating" \| "edge_hidden"/);
    expect(player).toMatch(/setMusicUiMode/);
    expect(player).toMatch(/staysActiveInBackground: true/);
    // Still a single Sound instance
    expect(player).toMatch(/let sound: Audio\.Sound \| null = null/);
    // Skip/pause races must not orphan playing Sounds
    expect(player).toMatch(/let loadSeq = 0/);
    expect(player).toMatch(/let playbackIntent = false/);
    expect(player).toMatch(/disposeSoundInstance/);
    expect(player).toMatch(/enqueueOp/);
  });

  it("mobile chrome implements mini, floating vinyl, and edge-hidden states", () => {
    const docked = readFileSync(join(root, "mobile/components/music/GlobalMiniPlayer.tsx"), "utf8");
    const float = readFileSync(join(root, "mobile/components/music/MusicMiniPlayer.tsx"), "utf8");
    const vinyl = readFileSync(join(root, "mobile/components/music/VinylDisc.tsx"), "utf8");
    // Docked mini owns the persistent bar + minimize / close
    expect(docked).toMatch(/music-mini-player/);
    expect(docked).toMatch(/music-mini-minimize/);
    expect(docked).toMatch(/stopPlayer/);
    expect(docked).toMatch(/setMusicUiMode\("floating"\)/);
    // Floating chrome is circular vinyl (not a second audio engine)
    expect(float).toMatch(/music-floating-player/);
    expect(float).toMatch(/music-floating-vinyl/);
    expect(float).toMatch(/music-edge-handle/);
    expect(float).toMatch(/edge_hidden/);
    expect(float).not.toMatch(/Audio\.Sound|createAsync/);
    expect(vinyl).toMatch(/VINYL_REV_MS/);
    expect(vinyl).toMatch(/useNativeDriver:\s*true/);
  });

  it("full player matches emerald reference controls and minimize without stopping", () => {
    const full = readFileSync(join(root, "mobile/app/music/now-playing.tsx"), "utf8");
    expect(full).toMatch(/#0A1F16|#0B3022/);
    expect(full).toMatch(/musicTheme\.emerald/);
    expect(full).toMatch(/music_lyrics|Lyrics/);
    expect(full).toMatch(/music_queue|music_upNext|Queue|Up next/);
    expect(full).toMatch(/setMusicUiMode\("mini"\)/);
    expect(full).toMatch(/Flexa Music/);
    expect(full).toMatch(/VinylDisc|music-full-vinyl/);
  });

  it("web store + GlobalMusicPlayer share four UI modes on one gAudio engine", () => {
    const store = readFileSync(join(root, "marketplace/src/lib/musicStore.ts"), "utf8");
    const gmp = readFileSync(join(root, "marketplace/src/components/GlobalMusicPlayer.tsx"), "utf8");
    const flexa = readFileSync(join(root, "marketplace/src/pages/FlexaMusic.tsx"), "utf8");
    expect(store).toMatch(/uiMode: MusicUiMode/);
    expect(store).toMatch(/musicSetUiMode/);
    expect(store).toMatch(/export function musicPlayTrack/);
    expect(store).toMatch(/export const gAudio/);
    expect(gmp).toMatch(/music-mini-player/);
    expect(gmp).toMatch(/music-floating-player/);
    expect(gmp).toMatch(/music-edge-handle/);
    expect(gmp).toMatch(/edge_hidden/);
    expect(gmp).not.toMatch(/new Audio\(/);
    expect(flexa).toMatch(/data-testid="music-full-player"/);
    expect(flexa).toMatch(/#0B3022/);
    expect(flexa).toMatch(/#159A68/);
  });

  it("enables iOS UIBackgroundModes audio (MediaSession FGS is a native rebuild)", () => {
    const app = readFileSync(join(root, "mobile/app.json"), "utf8");
    expect(app).toMatch(/"audio"/);
    // FOREGROUND_SERVICE_MEDIA_PLAYBACK / Continuity still needs a binary update —
    // intentionally not required for OTA player chrome (vinyl / mini / floating).
  });
});
