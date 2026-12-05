/**
 * Opens the native full-screen now-playing route when expanded is requested.
 * Playback stays on the shared musicPlayer.ts engine.
 */
import { usePathname, useRouter } from "expo-router";
import { useEffect } from "react";
import { useMusicPlayerOptional } from "@/context/MusicPlayerContext";
import { setMusicUiMode } from "@/lib/musicPlayer";

export function FullMusicPlayer() {
  const player = useMusicPlayerOptional();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!player?.track || !player.expanded) return;
    if (pathname?.includes("/music/now-playing")) return;
    setMusicUiMode("full");
    router.push("/music/now-playing");
  }, [player?.expanded, player?.track?.id, pathname, router, player]);

  return null;
}
