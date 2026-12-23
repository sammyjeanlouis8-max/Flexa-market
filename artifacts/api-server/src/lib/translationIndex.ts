// Older Drizzle deployments created a non-unique index with the desired name.
// ON CONFLICT needs uniqueness. Rebuild only when missing or non-unique, and
// serialize the cache cleanup with concurrent requests and other API workers.
export const ensureTranslationIndex = `
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_index
      WHERE indexrelid = to_regclass('message_translations_msg_lang_idx')
        AND indrelid = 'message_translations'::regclass AND indisunique AND indisvalid) THEN
    LOCK TABLE message_translations IN SHARE ROW EXCLUSIVE MODE;
    IF NOT EXISTS (SELECT 1 FROM pg_index
        WHERE indexrelid = to_regclass('message_translations_msg_lang_idx')
          AND indrelid = 'message_translations'::regclass AND indisunique AND indisvalid) THEN
      DELETE FROM message_translations older USING message_translations newer
        WHERE older.message_id = newer.message_id
          AND older.target_language = newer.target_language
          AND older.id < newer.id;
      DROP INDEX IF EXISTS message_translations_msg_lang_idx;
      CREATE UNIQUE INDEX message_translations_msg_lang_idx
        ON message_translations(message_id, target_language);
    END IF;
  END IF;
END
$migration$;`;
