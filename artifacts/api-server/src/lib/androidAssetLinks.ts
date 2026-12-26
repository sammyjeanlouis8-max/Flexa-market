import type { RequestHandler } from "express";

/** Only this known public file may bypass Express's default dotfile protection. */
export function serveAndroidAssetLinks(publicDir: string): RequestHandler {
  return (_req, res) => {
    res.type("application/json").set("Cache-Control", "public, max-age=300");
    res.sendFile(".well-known/assetlinks.json", {
      root: publicDir, dotfiles: "allow", cacheControl: false,
    }, (error) => {
      if (!error || res.headersSent) return;
      res.status((error as Error & { status?: number }).status === 404 ? 404 : 500)
        .set("Cache-Control", "no-store")
        .json({error:"Android association file unavailable"});
    });
  };
}
