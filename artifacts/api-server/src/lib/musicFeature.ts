import type { RequestHandler, Response } from "express";

// Only an explicit opt-in enables public playback. Restart all workers on change.
export const musicEnabled = () => process.env.FLEXA_MUSIC_ENABLED === "true";

export function musicUnavailable(res: Response) {
  res.set("Cache-Control", "private, no-store").status(503).json({
    code: "MUSIC_TEMPORARILY_DISABLED",
    error: "Flexa Music is temporarily disabled.",
  });
}

export const publicMusicGate: RequestHandler = (_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (musicEnabled()) next();
  else musicUnavailable(res);
};

export const adminMusicGate: RequestHandler = (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (
    musicEnabled() ||
    (req.method === "GET" &&
      /^\/(?:stats|storage-stats|artists|playlists|providers|[^/]+\/copyright-disputes)?\/?$/i.test(
        req.path,
      ))
  )
    next();
  else musicUnavailable(res);
};

export function isMusicKey(key: string) {
  return /(?:^|\/)music\//i.test(key) || key.split("/").includes("..");
}
