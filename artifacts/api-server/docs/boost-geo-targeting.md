# Boost Video — Geographic Audience Targeting

## Providers

| Priority | Provider | Key required | Notes |
|---|---|---|---|
| 1 | Haiti local index | No | Departments + communes (authoritative) |
| 2 | Google Places Autocomplete + Details | Optional `GOOGLE_PLACES_API_KEY` or `GOOGLE_MAPS_API_KEY` | Server-only; never exposed to clients |
| 3 | Photon (Komoot / OSM) | No | Worldwide fallback with Haiti coverage |
| 4 | Static country city index | No | Offline fallback |

Clients always call `GET /api/locations/autocomplete` (auth + 40 req/min). Results are cached ~10 minutes server-side. Debounce autocomplete ~220 ms on web and native.

## Map tiles

Interactive maps use OpenStreetMap tiles via Leaflet (CDN). No Mapbox/Google Maps tile key is required for the map canvas.

## Storage (DigitalOcean Postgres)

Canonical places are stored on the listing/boost audience as:

- Legacy columns: `boost_audience_country`, `boost_audience_state`, `boost_audience_cities`, `boost_audience_radius_km`
- Structured payload in `boost_audience_interests`: marker `__flexa_geo_places_v1__` + JSON array of places (`id`, coords, `radiusKm`, `polygon`, `bbox`, `provider`)

No schema migration required.

## Delivery

`/api/boost/random-video` applies country SQL gates, then `isInterstitialEligibleForGeoPlaces` (commune / department / radius / polygon). Reach estimates use a real `COUNT` of eligible Flexa Market users — never a fabricated budget formula.

## API configuration

```bash
# Optional — enables Google Places ahead of Photon
GOOGLE_PLACES_API_KEY=...   # or GOOGLE_MAPS_API_KEY
```

Google Cloud console recommendations when enabling Places:

- Restrict the key to Places API (Autocomplete + Place Details)
- Application restriction: server IP / VPC of the API host
- Do not embed the key in mobile or web bundles

## Estimated operating costs

| Volume | Photon / Haiti local | Google Places (if enabled) |
|---|---|---|
| Light (≤5k autocomplete/mo) | $0 | ~$0–$15 (Autocomplete + Details SKUs) |
| Medium (≤50k/mo) | $0 | ~$50–$200 depending on session pricing |
| Map tiles (OSM) | $0 (fair use) | N/A |

Default production path uses Haiti local + Photon → **$0 provider spend**. Enable Google only if Photon quality is insufficient for a market.

## Radius

Continuous **1–50 km** (presets 1 / 5 / 10 / 25 / 50). Polygon rings are capped at 64 vertices.
