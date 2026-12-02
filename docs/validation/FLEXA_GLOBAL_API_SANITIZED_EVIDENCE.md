# Sanitized API Evidence (no secrets / no PII)

Generated 2026-12-01 America/New_York from contract tests and static route review.  
**Not** captured from production customer traffic.

## Smart Scan — missing country

```http
POST /api/smart-scan/barcode
Content-Type: application/json

{ "code": "0123456789012" }
```

```json
{
  "code": "COUNTRY_REQUIRED",
  "error": "Select a marketplace country."
}
```
HTTP **400**

## Smart Scan — Wasabi SSRF rejection

```http
POST /api/smart-scan/photo
Authorization: Bearer <redacted>
Content-Type: application/json

{ "wasabiKey": "https://evil.example/x.jpg", "country": "Haiti" }
```

```json
{
  "error": "Invalid storage key. Remote URLs and unsafe paths are rejected.",
  "code": "INVALID_KEY"
}
```
HTTP **400**

## Native store — wallet balance blocked

```http
GET /api/wallet/balance
User-Agent: FlexaMarketAndroid/1.0
Authorization: Bearer <redacted>
```

```json
{
  "error": "Digital purchases are unavailable in the Android app.",
  "code": "ANDROID_DIGITAL_PURCHASE_UNAVAILABLE"
}
```
HTTP **403**

## Video impression frequency gate

```http
POST /api/videos/123/impression
Content-Type: application/json

{ "viewerKey": "device-abc", "source": "promo_feed" }
```

When over limit:

```json
{ "ok": true, "counted": false, "blocked": true, "reason": "max_impressions_24h" }
```

## Account deletion (shape)

```http
DELETE /api/users/me
Authorization: Bearer <redacted>
Content-Type: application/json

{ "password": "<redacted>" }
```

```json
{ "message": "Account deleted" }
```
Sessions invalidated via `tokenInvalidatedAt`; PII scrubbed to `[Deleted Account]`.
