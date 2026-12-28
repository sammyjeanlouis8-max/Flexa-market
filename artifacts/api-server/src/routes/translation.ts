import { localPhrase } from "../lib/legacyAi";
import { Router } from "express";
import { isAdminAccessSuspended, hasRole, requireAuth } from "../middlewares/auth";
import { db, messagesTable, usersTable, platformSettingsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { completeChat } from "../lib/flexaAi";

const router = Router();

/**
 * Keep well under edge budgets. Production previously returned HTML 504 because
 * App Platform rewrites application **502/503/504** into via_upstream HTML pages.
 * Prefer Gemini via completeChat and return **500 JSON** on soft failures.
 */
/** Gemini flash usually returns in <3s; keep under App Platform proxy budgets. */
const TRANSLATE_TIMEOUT_MS = 12_000;

const TRANSLATION_ENABLED_KEY = "translation_enabled";

/** App Platform HTML-replaces 502/503/504; use plain 500 so clients always get JSON. */
const TRANSLATE_UNAVAILABLE_STATUS = 500;

const LANG_NAMES: Record<string, string> = {
  en: "English",
  fr: "French",
  ht: "Haitian Creole",
  es: "Spanish",
  pt: "Portuguese",
  ar: "Arabic",
  zh: "Chinese",
  de: "German",
  it: "Italian",
  ru: "Russian",
};

async function isTranslationEnabled(): Promise<boolean> {
  const [setting] = await db
    .select({ value: platformSettingsTable.value })
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, TRANSLATION_ENABLED_KEY));
  return !setting || setting.value !== "false";
}

/** POST /api/messages/:id/translate — translate a single message (Gemini-first), cache result */
router.post("/messages/:id/translate", requireAuth, async (req, res): Promise<void> => {
  try {
    const enabled = await isTranslationEnabled();
    if (!enabled) {
      res.status(403).json({ error: "Translation is currently disabled by admin" });
      return;
    }

    const msgId = parseInt(req.params.id as string);
    if (isNaN(msgId)) {
      res.status(400).json({ error: "Invalid message ID" });
      return;
    }

    const targetLang = (req.body?.targetLanguage as string | undefined) || req.user!.preferredLanguage || "en";
    const targetLangName = LANG_NAMES[targetLang] ?? "English";

    // Fetch message
    const [msg] = await db
      .select({ isDeleted: messagesTable.isDeleted, content: messagesTable.content, messageType: messagesTable.messageType, conversationId: messagesTable.conversationId })
      .from(messagesTable)
      .where(eq(messagesTable.id, msgId));

    if (!msg || msg.isDeleted) { res.status(404).json({ error: "Message not found" }); return; }
    // Verify caller has access to the conversation (staff may translate for support).
    const isStaff = !isAdminAccessSuspended(req.user) && hasRole(req.user, "moderator");
    if (!isStaff) {
      const access = await db.execute(sql`
        SELECT id FROM conversations
        WHERE id = ${msg.conversationId}
          AND (buyer_id = ${req.userId!} OR seller_id = ${req.userId!})
        LIMIT 1
      `);
      if (!access.rows.length) { res.status(403).json({ error: "Access denied" }); return; }
    }

    if (msg.messageType !== "text" || !msg.content?.trim()) {
      res.status(400).json({ error: "Only text messages can be translated" });
      return;
    }

    // Serve from cache when available
    const cached = await db.execute(sql`
      SELECT translated_text, detected_language
      FROM message_translations
      WHERE message_id = ${msgId} AND target_language = ${targetLang}
      LIMIT 1
    `);
    if (cached.rows.length > 0) {
      const row = cached.rows[0] as any;
      res.json({ translatedText: row.translated_text, detectedLanguage: row.detected_language, fromCache: true });
      return;
    }

    if (req.body?.aiConsent === undefined) {
      const local = localPhrase(msg.content, targetLang);
      if (local) {
        res.json({
          translatedText: local.translatedText,
          detectedLanguage: LANG_NAMES[local.source],
          fromCache: false,
          provider: "local",
        });
        return;
      }
    }
    if (req.body?.aiConsent !== "translation-v1") {
      res.status(403).json({ code: "AI_CONSENT_REQUIRED", error: "Confirm AI translation first." });
      return;
    }

    const result = await completeChat({
      system:
        "You are a translation API. Respond with ONLY a raw JSON object — no markdown, no backticks, no code fences, no explanation.",
      messages: [{
        role: "user",
        content:
          `Detect the language of the following text and translate it to ${targetLangName}. ` +
          `Return ONLY this exact JSON structure with no other text:\n` +
          `{"detectedLanguage":"<language name in English>","translatedText":"<translation>"}\n` +
          `If the text is already in ${targetLangName}, return the original text as translatedText.\n\n` +
          `Text: ${JSON.stringify(msg.content)}`,
      }],
      maxTokens: 1024,
      temperature: 0.2,
      timeoutMs: TRANSLATE_TIMEOUT_MS,
    });

    const rawText = (result.text || "").trim();
    const stripped = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();

    let detectedLanguage = "Unknown";
    let translatedText = msg.content;
    const candidates = [stripped, rawText, rawText.match(/\{[\s\S]*\}/)?.[0] ?? ""];
    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        detectedLanguage = parsed.detectedLanguage ?? "Unknown";
        translatedText = parsed.translatedText ?? msg.content;
        break;
      } catch { /* try next */ }
    }

    // Serialize with deletion. Never repopulate the cache after the text is removed.
    const saved = await db.execute(sql`
      WITH original AS (
        SELECT id FROM messages WHERE id = ${msgId} AND NOT is_deleted
          AND content = ${msg.content} FOR UPDATE
      )
      INSERT INTO message_translations (message_id, target_language, translated_text, detected_language, created_at)
      SELECT id, ${targetLang}, ${translatedText}, ${detectedLanguage}, NOW() FROM original
      ON CONFLICT (message_id, target_language)
      DO UPDATE SET translated_text = EXCLUDED.translated_text, detected_language = EXCLUDED.detected_language
      RETURNING message_id
    `);

    if (!saved.rows.length) { res.status(404).json({ error: "Message removed" }); return; }
    res.json({
      translatedText,
      detectedLanguage,
      fromCache: false,
      provider: result.provider,
      model: result.model,
    });
  } catch (err: any) {
    req.log?.error?.({ err }, "[translation] translate failed");
    const timedOut =
      err?.name === "TimeoutError" ||
      /timed out|aborted|timeout/i.test(String(err?.message ?? ""));
    const notConfigured = err?.code === "AI_NOT_CONFIGURED";
    // Never emit 502/503/504 — App Platform rewrites those to HTML via_upstream.
    const status = TRANSLATE_UNAVAILABLE_STATUS;
    const message = timedOut
      ? "Translation timed out. Please try again."
      : notConfigured
        ? "Translation service not configured"
        : "Translation failed. Please try again.";
    res.status(status).json({
      error: message,
      code: timedOut ? "TRANSLATE_TIMEOUT" : notConfigured ? "TRANSLATE_NOT_CONFIGURED" : "TRANSLATE_FAILED",
    });
  }
});

/** PATCH /api/auth/translate-preference — toggle the user's auto-translate setting */
router.patch("/auth/translate-preference", requireAuth, async (req, res): Promise<void> => {
  const enabled = !!req.body?.enabled;
  const [updated] = await db
    .update(usersTable)
    .set({ translateMessages: enabled } as any)
    .where(eq(usersTable.id, req.userId!))
    .returning();
  res.json({ translateMessages: (updated as any).translateMessages ?? enabled });
});

/** GET /api/admin/translation-settings — enabled flag + usage stats */
router.get("/admin/translation-settings", requireAuth, async (req, res): Promise<void> => {
  if (!req.user?.isAdmin && !req.user?.isSuperAdmin) { res.status(403).json({ error: "Admin required" }); return; }
  const enabled = await isTranslationEnabled();
  const stats = await db.execute(sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(CASE WHEN created_at > NOW() - INTERVAL '1 day'  THEN 1 END)::int AS today,
      COUNT(CASE WHEN created_at > NOW() - INTERVAL '30 days' THEN 1 END)::int AS this_month
    FROM message_translations
  `);
  const row = stats.rows[0] as any;
  res.json({ enabled, stats: { total: row?.total ?? 0, today: row?.today ?? 0, thisMonth: row?.this_month ?? 0 } });
});

/** PATCH /api/admin/translation-settings — enable or disable translation globally */
router.patch("/admin/translation-settings", requireAuth, async (req, res): Promise<void> => {
  if (!req.user?.isAdmin && !req.user?.isSuperAdmin) { res.status(403).json({ error: "Admin required" }); return; }
  const enabled = !!req.body?.enabled;
  await db.execute(sql`
    INSERT INTO platform_settings (key, value, updated_at)
    VALUES (${TRANSLATION_ENABLED_KEY}, ${String(enabled)}, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `);
  res.json({ enabled });
});

export default router;
