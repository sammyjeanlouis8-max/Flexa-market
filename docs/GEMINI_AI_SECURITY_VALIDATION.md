# Gemini AI — Security Validation Report

Date: 2026-12-02 (America/New_York)

## Controls implemented

| Control | Status |
|---|---|
| API keys server-only (`GEMINI_API_KEY`) | Pass — never returned in API JSON; admin shows `keyPresent` only |
| Image magic-byte + MIME validation | Pass — `aiImageSecurity.ts` |
| File size / dimension limits | Pass — configurable max bytes / dims |
| Prompt-injection scrub on seller text | Pass — basic phrase filtering |
| Structured AI output Zod validation | Pass — product / autoparts / visual schemas |
| Rate limits (per-route + per-user daily + global) | Pass |
| Spend estimate cap (no auto billing) | Pass — `AI_DAILY_SPEND_LIMIT_USD` |
| Explicit `AI_PROVIDER=gemini` does not fall back to paid Anthropic | Pass |
| Digital checkout disabled | Pass — `DIGITAL_CHECKOUT_DISABLED` |
| No vehicle fitment from image alone | Pass — schema forces `compatibilityInferredFromImageOnly: false` |
| Chatbot read-only / no invented prices | Pass — existing FlexaBot rules + Gemini via shared client |
| Description optional for publish | Pass — frontend + mobile validation relaxed; DB `text not null` accepts `""` |

## Residual risks / limitations

- Client-side image compression preferred; server does not re-encode without `sharp`.
- True visual embedding similarity is **not** implemented; UI labels keyword/DB matches honestly.
- Production Gemini ping requires DO env; this agent VM has no `GEMINI_API_KEY`.
- Review Google Gemini data-processing terms before enabling high-volume customer image processing.
