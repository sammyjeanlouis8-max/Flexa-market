# RCA — Message translate HTML 504 (2026-12-07)

## Symptom
`POST /api/messages/:id/translate` returned **HTTP 504** with **Cloudflare/App Platform HTML** in ~50–90ms (`via_upstream` / “App Platform failed to forward this request to the application”).

## Root cause (layered)

1. **Original (#542):** Route was **Anthropic-only**. On production Anthropic was not configured while Gemini was (`GET /flexa-ai/status` → `available:true`, `provider:gemini`). Handler returned **`503` JSON**, which App Platform rewrote to HTML (shown as CF 504).
2. **Post-#542 deploy verification (2026-12-07 ~19:55Z):** After Gemini `completeChat` + **502 JSON**, live probes still saw HTML — but the page now said **`Error code: 502` via_upstream**. App Platform also HTML-wraps application **502** (and **504**), not only 503.
3. Confirmed: deterministic routes (`400` invalid id, `404` missing message, `200` `/flexa-ai/product-assist`, `200` `/admin/driver-reviews`) return JSON. Only gateway-class statuses from the app are rewritten.

## Fixes
- **#542:** Route message translate through shared **`completeChat`** (Gemini-first); map soft failures away from 503.
- **Follow-up:** Soft LLM failures must use **`500` JSON** (never **502/503/504**). Disabled capability → **403**. Timeout path also uses **500** + `TRANSLATE_TIMEOUT` code (not 504). Include short `detail` for ops without leaking secrets.
- Keep staff access + DB cache; bound with `timeoutMs: 4000`.

## Post-#542 live evidence (before 500 hotfix)
| Probe | Result |
|---|---|
| `GET /admin/driver-reviews` | **200 JSON** PASS |
| `GET /admin/driver-tips` | **200 JSON** PASS |
| `POST /messages/not-a-number/translate` | **400 JSON** PASS (proves Express reached) |
| `POST /messages/1/translate` | **504 HTML** (`Error code: 502` via_upstream) |
| `POST /flexa-ai/translate` | **504 HTML** (`Error code: 502` via_upstream) |
| `GET /flexa-ai/status` | Gemini configured + available |
| `GET /admin/translation-settings` | `enabled:true` |

## Remaining functional gap
Gemini is configured, but the live LLM call still fails quickly (~200–300ms) before the 500 hotfix. After JSON is restored, use `detail` / App Platform logs to finish the provider-side fix. Do not treat HTML wrap as “timeout”.

## Ops
Confirm `GEMINI_*` / `AI_INTEGRATIONS_*` on App `4a94f9b4-6ede-453e-9e8c-f1439d3ade6d`. After deploy, expect JSON **200/400/403/404/429/500** — never HTML via_upstream for translate routes.
