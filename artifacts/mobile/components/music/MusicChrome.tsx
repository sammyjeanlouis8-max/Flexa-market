/**
 * Music UI chrome loaded only when Flexa Music is enabled.
 * Keeps mini/full players and ad-break host out of the cold start graph when off.
 */
import React from "react";
import { FullMusicPlayer } from "@/components/music/FullMusicPlayer";
import { GlobalMiniPlayer } from "@/components/music/GlobalMiniPlayer";
import { MusicMiniPlayer } from "@/components/music/MusicMiniPlayer";
import { MusicAdBreakHost } from "@/components/music/MusicSponsoredBreak";

export function MusicChrome() {
  return (
    <>
      <GlobalMiniPlayer />
      <MusicMiniPlayer />
      <FullMusicPlayer />
      <MusicAdBreakHost />
    </>
  );
}
