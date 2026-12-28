# Gemini AI Production Integration

Branch: `feature/gemini-ai-global-search`

## Environment (DigitalOcean — `flexa-market` / lionfish-app)

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Server-only Google Gemini API key (never expose) |
| `GEMINI_MODEL` | Default `gemini-2.5-flash` |
| `AI_PROVIDER` | `gemini` \| `anthropic` \| `auto` (default `auto`) |
| `AI_ENABLED` / `FLEXA_AI_ENABLED` | Master switch |
| `AI_GLOBAL_DAILY_REQUEST_LIMIT` | Global daily request cap |
| `AI_DAILY_SPEND_LIMIT_USD` | Estimated spend cap (does not enable billing) |

Do **not** reconnect Neon or create another DO app/database. Existing Postgres `flexa-market-db` + Wasabi remain.

## Verify key presence (no value leakage)

```bash
# On the API host / runtime logs only:
node -e "console.log(process.env.GEMINI_API_KEY ? 'GEMINI_API_KEY=present' : 'GEMINI_API_KEY=missing')"
# Super Admin: POST /api/admin/ai/ping → { ok, model, latencyMs, keyPresent }
# Super Admin: GET /api/admin/ai/control → geminiKeyPresent boolean only
```

## API endpoints (new / extended)

- `POST /api/listings/visual-search` — Gemini vision → DB keyword matches
- `GET|POST /api/search/global` — cross-module search
- `POST /api/flexa-ai/scan-product` — product image assist
- `POST /api/flexa-ai/autoparts-scan` — auto parts assist (no fitment from image alone)
- `GET /api/admin/ai/control` / `PATCH` / `POST /api/admin/ai/ping`
- `GET /api/admin/ai/usage` / `GET /api/admin/ai/search-intelligence`
- Digital Services under `/api/services/digital/*` (checkout returns `DIGITAL_CHECKOUT_DISABLED`)

## Rollback

1. Set `AI_ENABLED=0` (or Super Admin Disable AI) — manual sell + text search continue.
2. Revert deploy to previous `main` image / unmerge this branch.
3. Migrations are additive (`IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`) — safe to leave tables.

## Limitations

- No embedding index → no true visual similarity; matches are AI-keyword → DB text.
- Digital checkout remains disabled until store payment requirements verified.
- Vehicle compatibility is never inferred from images alone.
- Production Gemini connectivity depends on DO env `GEMINI_API_KEY` (not available in this agent VM unless injected).
