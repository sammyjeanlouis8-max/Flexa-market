# RCA — Message translate HTML 504 (2026-12-07)

## Symptom
`POST /api/messages/:id/translate` returned **HTTP 504** with **Cloudflare/App Platform HTML** in ~50–90ms (`via_upstream (503 -)` / “App Platform failed to forward this request to the application”).

Lowering Anthropic `withTimeout` (12s→8s→5s) could not fix this — the app never reached the model call.

## Root cause
1. Route was **Anthropic-only** (`AI_INTEGRATIONS_ANTHROPIC_*`). On production, Anthropic client was **not configured** while **Gemini was** (`GET /flexa-ai/status` → `available:true`, `provider:gemini`).
2. Handler returned **`res.status(503).json({ error: "Translation service not configured" })`**.
3. DigitalOcean App Platform **rewrites application 503** into the HTML error page (shown to clients as CF 504). Confirmed: sibling LLM routes that emit 503 (`/flexa-ai/translate`, `/flexa-ai/support`, …) show the same HTML; deterministic non-LLM `/flexa-ai/product-assist` returns JSON 200.

## Fix (#542)
- Route message translate through shared **`completeChat`** (Gemini-first).
- On soft failure / not configured, return **502 JSON** (never 503) so App Platform does not HTML-wrap.
- Keep staff access + DB cache; bound with `timeoutMs: 4000`.
- Flexa AI `runCapability` also maps 500/503 → **502 JSON**.

## Ops
Confirm `GEMINI_*` / `AI_INTEGRATIONS_*` remain set on App `4a94f9b4-6ede-453e-9e8c-f1439d3ade6d`. After deploy, expect JSON 200/400/404/502/504 — never HTML via_upstream for this route.
