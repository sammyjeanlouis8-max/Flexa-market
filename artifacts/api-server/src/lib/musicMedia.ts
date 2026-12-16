import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { isMusicKey, musicEnabled } from "./musicFeature";

// Music and voice notes can share the uploads/audio namespace. Check ownership
// without creating tables, modifying objects or relying on the caller's role.
export async function restrictedMusicObject(key: string): Promise<boolean> {
  if (musicEnabled()) return false;
  if (isMusicKey(key)) return true;
  if (!/^uploads\/audio\//i.test(key)) return false;
  const catalog = await db.execute(sql`
    SELECT EXISTS (
      SELECT 1 FROM music_tracks WHERE storage_key = ${key} OR audio_url = ${key}
        OR right(split_part(audio_url, '?', 1), length(${key}::text) + 1) = '/' || ${key}
    ) AS track, to_regclass('music_upload_claims') IS NOT NULL AS claims
  `);
  if (catalog.rows[0]?.track) return true;
  if (!catalog.rows[0]?.claims) return false;
  const claims = await db.execute(sql`
    SELECT 1 FROM music_upload_claims WHERE storage_key = ${key} LIMIT 1
  `);
  return claims.rows.length > 0;
}
