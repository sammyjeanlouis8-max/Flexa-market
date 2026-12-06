# Flexa Music — Ultra Pro Max Global Audit
## Web • iOS • Android — Audit-First (No Corrections)

**Date:** 2026-12-05 (America/New_York)  
**Branch:** `cursor/music-ultra-pro-max-audit-9bb2`  
**Base:** `origin/main` @ `4a7e8b336f2c4d525c9282b3c5aa51bb12790479`  
**Pull request:** *(created with this report)*  
**Constraint:** AUDIT ONLY — no production changes, no OTA, no native builds, no Neon, no interference with PRs #444 / #445 / #447.

**Benchmarks used as quality references (not design copies):** Spotify, SoundCloud, Apple Music, Audiomack, YouTube Music.

---

## A. Executive Summary

Flexa Music is a **substantially built** vertical with a real Wasabi-backed upload/stream pipeline, a shared web HTML5 + MediaSession player, a native Expo AV player with background audio flags, discovery home UI, likes/comments/follows, admin playlist tooling, and a commerce kill-switch currently **off** (`MUSIC_COMMERCE_ENABLED = false`).

It is **not production-ready as a professional streaming product**. Critical gaps vs reference apps:

| Gap | Severity |
|---|---|
| No listener-owned playlist create/edit/reorder API (admin-only playlists) | **P0** |
| Track **Report** menu item is a no-op (`action: onClose`) | **P0** |
| Unauthenticated stream / `stream-url` with no sale paywall | **P0** |
| Sponsored ad-break hosts never mounted (web + native) | **P0** |
| Native lock-screen MediaSession absent; physical device QA **BLOCKED** | **P0** release gate |
| Admin `GET /api/admin/music` + `/stats` missing (UI broken) | **P1** |
| Admin Music UI chrome reachable without login | **P1** |
| Native missing earnings + public `/music/play/:id` screen | **P1** |
| Physical iOS/Android playback & Dynamic Island | **BLOCKED** |
| Staging Postgres / live engagement fraud proof | **BLOCKED** |

**Production readiness score: 54/100** (see §Scores; revised after inventory deepen). Do **not** declare Flexa Music production-ready without physical-device background playback proof, report/moderation workflow, listener playlists, stream paywall/auth review, mounted ad-break hosts, and staging validation.

### Addendum — inventory agents (2026-12-05)

Deep inventory from [Inventory web Music pages](bc-4013c946-6068-5eb2-867b-c4535f7d35de), [Inventory native Music screens](bc-1048f141-e081-5441-a4ed-0a4996a5a51e), and [Audit Music API backend](bc-85bea289-a5c8-5bcb-b856-694a85df6a74) confirmed additional defects below (code-verified on this branch).

---

## B. Complete Page Inventory

### Web (marketplace)

| # | Route / View | File | Status | Notes |
|---|---|---|---|---|
| 1 | `/music` Home tab | `FlexaMusic.tsx` + `MusicHome.tsx` | **PASS** (UI loads; data depends on API) | Featured, Recently Played, New Releases |
| 2 | `/music` Explore tab | same | **PASS** (UI) | Curated playlists; local empty without API |
| 3 | `/music` Library tab | same | **PASS** (UI) | Favorites + sponsored ads history |
| 4 | `/music` Profile tab | same | **PASS** (UI) | Guest shows 0 favorites; Add Music / Artist studio |
| 5 | `/music` Search panel | same | **PASS** (UI) | Opens explore + search field |
| 6 | `/music` Full player view | same + `musicStore.ts` | **PASS** (prod-api session) | Play/pause/prev/next/queue UI observed |
| 7 | Global mini player | `GlobalMusicPlayer.tsx` | **PASS** (prod-api session) | Pill mini player over content |
| 8 | `/music` Upload view (in-SPA) | `FlexaMusic.tsx` | **NOT TESTED** submit | Form present when artist tools available |
| 9 | `/music` Artist plan / paywall views | `FlexaMusic.tsx` | **NOT TESTED** | Commerce flag off → uploads free |
| 10 | `/music` Artist profile view | `FlexaMusic.tsx` | **NOT TESTED** deep | Follow UI present |
| 11 | `/music/upload` | `FlexaMusicUpload.tsx` | **PASS** (form UI) | Wasabi signature flow documented |
| 12 | `/music/earnings` | `FlexaMusicEarnings.tsx` | **BLOCKED** | Redirects to login |
| 13 | `/music/sponsored-ads` | `MusicSponsoredAds.tsx` | **PASS** (empty state) | |
| 14 | `/admin/music` | `AdminMusic.tsx` | **FAIL** (auth UX) | Dashboard chrome visible while guest; stats 0 |
| 15 | `/music/play/:id` | `MusicPublicPlayer.tsx` | **PASS** with prod API; **FAIL** without | OG/share player |
| 16 | `/dev/music-sponsored-ads-preview` | preview page | **PASS** | Dev-only ad demo |

**Web pages discovered:** 16 route/view surfaces (including in-SPA views).  
**Web pages opened/screenshot:** 12+ distinct captures under `docs/audits/music-ultra-pro-max/screenshots/`.  
**Web pages not deeply functionally tested:** earnings (auth), upload submit, artist plan payment, admin mutations, playlist CRUD by listeners.

### Native (Expo Router — shared iOS/Android code)

| # | Route | File | Completeness |
|---|---|---|---|
| 1 | `/(tabs)/music` / `/music` | `app/(tabs)/music.tsx`, `app/music.tsx` | Partial–complete shell |
| 2 | `/music/search` | `app/music/search.tsx` | Present |
| 3 | `/music/library` | `app/music/library.tsx` | Present |
| 4 | `/music/playlists` | `app/music/playlists.tsx` | Present (catalog) |
| 5 | `/music/playlist/[id]` | `app/music/playlist/[id].tsx` | Present |
| 6 | `/music/now-playing` | `app/music/now-playing.tsx` + `FullMusicPlayer.tsx` | Present |
| 7 | `/music/upload` | `app/music/upload.tsx` | Present (draft/progress in static tests) |
| 8 | `/music/profile` | `app/music/profile.tsx` | Present |
| 9 | `/music/sponsored-ads` | `app/music/sponsored-ads.tsx` | Present |
| 10 | Global mini player | `GlobalMiniPlayer.tsx` / `MusicMiniPlayer.tsx` | Present |
| — | Vinyl / TrackRow / MusicShell | components | Present |

**Native screens discovered:** 10 route screens + player chrome.  
**Native interactive UI:** **NOT TESTED** (no simulator/emulator session this audit; static source + `node --test` only).  
**Physical iOS:** **BLOCKED**. **Physical Android:** **BLOCKED**.

### Totals

| Metric | Count |
|---|---|
| Total pages/surfaces discovered (Web + Native unique) | **26** |
| Pages visually tested (Web screenshots) | **12** |
| Pages code-inspected only | **14** |
| Pages not tested (physical/native interactive + auth walls) | **earnings + all native interactive + admin mutations** |
| Platforms with interactive UI tests | Web only |
| Platforms BLOCKED | Physical iOS, Physical Android |

---

## C. Music Player Findings

### Web (`musicStore.ts` + `FlexaMusic` / `GlobalMusicPlayer`)

| Capability | Status | Evidence |
|---|---|---|
| Play / Pause / Resume | **PASS** | Screenshot `music-web-player-after-featured-play_prodapi.png`; audio `paused:false` observed |
| Next / Previous | **PASS** (code) | Circular next; prev restarts after 3s then goes back |
| Seek / progress | **PASS** (code + UI) | MediaSession seek handlers; progress UI |
| Shuffle / Repeat off/one/all | **PASS** (code) | Explicit wrap rules when repeat disabled |
| Queue | **PASS** (code) | Single global audio element |
| Simultaneous multi-track | **PASS** (architecture) | One `gAudio` singleton |
| Volume / mute | **PASS** (code) | State fields present |
| First/last track | **PASS** (code review) | No unexpected wrap when `repeat === "off"` on natural end |
| Error recovery | **NOT TESTED** live | |

### Native (`musicPlayer.ts` + expo-av)

| Capability | Status |
|---|---|
| Single `Audio.Sound` session | **PASS** (code) |
| Soft interruption latch / resume | **PASS** (code + unit tests; 36/37 native music tests) |
| Circular skip wiring | **PASS** (static test) |
| Ad-break on natural finish | **FAIL** unit: `musicSponsoredAds.test.js` — “count before silence gate” |
| Full interactive playback | **NOT TESTED** |

---

## D. Mini Player Findings

| Item | Web | Native |
|---|---|---|
| Persistent while navigating Music | **PASS** (observed) | **PASS** (code: `GlobalMiniPlayer`) |
| Thumbnail / title / artist | **PASS** (truncation **P2**) | **PASS** (code) |
| Play/pause/next | **PASS** | **PASS** (code) |
| Expand / close | **PASS** | **PASS** (code) |
| Safe-area / tab overlap | **P2** risk (floats over list) | **P1** risk vs Music tab bar — needs device check |
| Outside Music module visibility | **NOT TESTED** product decision | Market tab bar hides while Music focused (static test **PASS**) |
| Preserve position on reopen | **PASS** (code intent) | **PASS** (hydrate + context) |

---

## E. Background Playback Findings

| Item | Status |
|---|---|
| iOS `UIBackgroundModes` includes `audio` | **PASS** (`app.json`) |
| `staysActiveInBackground: true` | **PASS** (code) |
| Soft interrupt DoNotMix | **PASS** (code) |
| Lock Screen / Control Center / Dynamic Island | **NOT TESTED** / **BLOCKED** (no device) |
| Android MediaSession notification / FGS | **NOT TESTED** / **BLOCKED** |
| Force-quit survival | **N/A** — OS may kill; do not promise |
| New native binary needed for audio session changes | **Yes** if Info.plist / native modules change; current `audio` mode already in binary config |

**Honest statement:** Background *configuration* exists; background *behavior* on real hardware is **BLOCKED** until Super Admin provides TestFlight/Play builds + devices.

---

## F. Music Upload Architecture

**Fully integrated into Flexa Music** (not an external composer app).

**Dependencies:**
1. Authenticated `POST /api/music/upload-signature`
2. One-use Wasabi put-proxy `PUT /api/storage/uploads/put-proxy/:token`
3. `POST /api/music/register` (metadata only) **or** legacy multipart `POST /api/music/upload`
4. Object storage: **Wasabi** (primary); legacy Cloudinary `cld:` keys still streamable

| Check | Status |
|---|---|
| Audio + cover selection UI | **PASS** (screenshot upload form) |
| Progress via XHR | **PASS** (code `MusicUpload.tsx`) |
| Draft / cancel / retry | Partial (native static test claims draft; web cancel **NOT TESTED**) |
| Large file / flaky network | **NOT TESTED** |
| Explicit / copyright fields | Present on admin/multipart path; consumer UX incomplete |
| External site required? | **No** for core path |
| Recommendation | Keep Wasabi proxy; harden UX for resume/retry (**P1**) — do not replace without approval |

---

## G. Artist Experience

| Feature | Status |
|---|---|
| Upload + register own tracks | **PASS** (architecture) |
| Edit/delete own tracks (ownership check) | **PASS** (API 403 if not owner) |
| Artist plan / free song limit | Implemented; commerce **disabled** → free uploads |
| Artist profile / follow | Partial — follow uses API + **localStorage** cache |
| Album creation as first-class entity | **Missing** (album is a string field) |
| Independent dashboard (earnings) | **BLOCKED** without auth; commerce off |
| Stats | Admin-side + impression system; artist self-serve depth **P2** |

---

## H. Discovery and Search

| Feature | Status |
|---|---|
| Home featured / recent / new | **PASS** with production API data |
| Explore playlists | **PASS** (curated; e.g. Rap Kreyòl, Afrobeat, Kompa) |
| Search UI | **PASS** |
| Search accuracy / suggestions | **NOT TESTED** deeply |
| Fake Hotel-Karibe-style mock catalogs | Not observed in Music home with prod API |
| Personalized recommendations | **Missing** / rudimentary |
| “Playlists coming soon” local empty | Expected without API — not fake stats |

---

## I. Playlists and Engagement

| Feature | Status |
|---|---|
| Public/admin playlists GET | **PASS** |
| Listener create/edit/delete/reorder playlist | **FAIL / Missing** — only `/api/admin/music/playlists*` writes |
| Favorites / likes | **PASS** (API + UI) |
| Comments / replies / reactions | **PASS** (API present) |
| Follow artists | **PASS** with sync caveats (**P1**) |
| Share track deep link `/music/play/:id` | **PASS** |
| Report track | **FAIL** — menu closes only, no `/reports` call |
| Play counters / play-progress | **PASS** (API); fraud-hardening **NOT TESTED** |
| Recently played | Client-side history in home |

---

## J. Streaming Architecture

```
Wasabi object (uploads/audio/* or music/audio/*)
  → GET /api/music/stream/*key  (Range forwarded)
  → HTMLMediaElement / expo-av
```

| Item | Status |
|---|---|
| HTTP Range proxy | **PASS** (code) |
| Key allowlist | **PASS** |
| Adaptive bitrate / HLS / transcoding | **Not implemented** |
| Full-file risk on poor networks | **P1** — single-file progressive only |
| CDN | Not verified; Wasabi + app proxy |
| Concurrent listeners | Stateless stream proxy — scales with DO bandwidth |

---

## K. Copyright and Moderation

| Item | Status |
|---|---|
| `copyright_status` field + admin PUT | **PASS** (schema/admin) |
| Default `verified` on some insert paths | **P0 risk** — may over-claim rights without evidence |
| Listener report → moderation queue | **FAIL** (UI stub) |
| DMCA / appeals workflow | Admin tabs exist; end-to-end **NOT TESTED** |
| External catalogs (Jamendo/Pixabay import) | Admin import tools exist — **legal review required** before public use |
| Claim “copyright-free” | **Do not** — no evidence |

---

## L. Backend and Database

**Key endpoints (non-exhaustive):**  
`GET /music`, playlists, library, stream, stream-url, like/dislike, comments, play-progress, engagement, activity, upload-signature, register, upload, put/delete own track, artist plan/subscribe, buy/buy wallet, admin CRUD/import/copyright/storage-stats/playlists.

**AuthZ highlights:**
- Artist edit/delete ownership enforced (**PASS**).
- Admin routes `requireAdmin` (**PASS** at API).
- Stream endpoint is public for allowlisted keys (**acceptable** for playback; hotlinking risk **P2**).

**Mock data:** Commerce disabled; no fabricated Hotel Karibe ledgers observed in Music. Admin zeros when unauthenticated/local.

**Preserve:** DigitalOcean App Platform, DO Postgres, Wasabi, existing auth/messaging/Gemini. **No Neon.**

---

## M. Security and Privacy

| Issue ID | Finding | Severity |
|---|---|---|
| MUSIC-SEC-001 | `/admin/music` renders full admin chrome to guests | **P1** |
| MUSIC-SEC-002 | Report track is a no-op — abuse path missing | **P0** |
| MUSIC-SEC-003 | Stream URL proxy may be hotlinkable | **P2** |
| MUSIC-SEC-004 | Follow state dual-written to localStorage | **P2** |
| MUSIC-SEC-005 | Upload MIME/size validated server-side (signature) | **PASS** (code) |
| MUSIC-SEC-006 | Cannot edit others’ tracks | **PASS** |

Credentials were never printed. Destructive prod tests not run.

---

## N. Performance and Infrastructure Costs

### Verified vs estimated

- **Verified:** Progressive Wasabi streaming via API proxy; no HLS; storage-stats admin endpoint exists.  
- **Not measured this audit:** Live DO CPU/RAM, real Wasabi GB, CDN hit rates.

### Cost model (estimates only)

**Assumptions (state clearly):**
- Average encode ≈ **160 kbps** AAC/MP3 equivalent (typical mobile progressive; **not measured** from catalog).
- Bytes/hour ≈ 160e3/8 * 3600 ≈ **72 MB/hour** per listener stream (egress).
- No adaptive ladder → full quality always.
- Storage: assume avg track 4 min @ 160 kbps ≈ **4.8 MB/track**; covers ≈ 0.2 MB.

**Monthly egress (GB) ≈ listeners × hours/day × 30 × 0.072**

| Listeners | 0.5 h/day | 1 h/day | 3 h/day |
|---|---|---|---|
| 1,000 | ~1.1 TB | ~2.2 TB | ~6.5 TB |
| 5,000 | ~5.4 TB | ~11 TB | ~32 TB |
| 10,000 | ~11 TB | ~22 TB | ~65 TB |
| 20,000 | ~22 TB | ~43 TB | ~130 TB |
| 50,000 | ~54 TB | ~108 TB | ~324 TB |

**USD order-of-magnitude (illustrative):** Using public cloud egress ballparks ~$0.01–$0.12/GB depending on DO bandwidth packages / Wasabi egress policy — **$ hundreds to tens of thousands / month** at 50k × 3h without CDN caching. Exact Flexa DO plan pricing was **NOT verified** this audit.

**Recommendation:** Keep progressive for launch; add CDN caching for hot tracks before 10k DAU; defer expensive transcoder farms until Super Admin approves. Prefer shorter previews for anonymous users.

---

## O. Monetization and App Store Compliance

| Item | Status |
|---|---|
| `MUSIC_COMMERCE_ENABLED` | **false** (free listening/upload) |
| Artist subscribe / track buy / wallet buy | Code present; **inactive** |
| Premium upsell UI (“Flexa Premium · Free”) | **P2** confusing CTA while commerce off |
| Native Wallet / FM Card | **Must not** appear — Music native should stay Stripe-free for digital goods until IAP design approved |
| Apple/Google IAP for digital music/subs | **Required** before enabling paid digital music in iOS/Android — **NOT implemented** as store-compliant IAP |
| Free-launch policy | **Preserved** — do not activate charges |

---

## P. Cross-Platform Parity

| Area | Web | iOS | Android |
|---|---|---|---|
| Home / Explore / Library / Profile | Yes | Yes (routes) | Yes (shared) |
| Full + mini player | Yes | Yes (code) | Yes (code) |
| MediaSession lock screen | Yes (web Media Session API) | Configured / **unproven** | Configured / **unproven** |
| Upload | Yes | Yes (code) | Yes (code) |
| Admin Music | Web only | N/A | N/A |
| Dynamic Island | N/A | **NOT TESTED** | N/A |
| Interactive parity proof | Partial | **BLOCKED** | **BLOCKED** |

No WebView replacement of native Music screens observed (sponsored break static test asserts native UI).

---

## Q. Prioritized Issue Register

### P0 — Critical

| ID | Platform | Screen | Repro | Expected | Actual | Root cause | Files | Fix | Effort | Risk |
|---|---|---|---|---|---|---|---|---|---|---|
| MUSIC-P0-001 | Web/Native | Track menu | Open ⋯ → Report | Creates moderation report | Closes menu only | Stub handler `action: onClose` | `FlexaMusic.tsx` ~258 | Wire `reportContent` / `/reports` (+ music track target type) | S | Abuse/legal |
| MUSIC-P0-002 | All | Playlists | Listener creates playlist | CRUD works | Only admin playlist writes | No user playlist API | `music.ts` admin-only | Add user playlist tables/API | L | Product gap vs Spotify |
| MUSIC-P0-003 | iOS/Android | Background | Lock device during play | System controls work | **BLOCKED** unverified; **no MediaSession** in native code | expo-av background only; no lock-screen metadata | `musicPlayer.ts`, `app.json` | Device QA; MediaSession/module may need **native binary** | M | Store rejection / UX |
| MUSIC-P0-004 | Web/API | Stream | Request `/api/music/stream/*` or `stream-url` without purchase | Sale tracks gated | Unauthenticated Range stream + signed URL | No paywall on stream | `music.ts` ~1839–1912 | AuthZ + purchase check before stream | M | Revenue/leak |
| MUSIC-P0-005 | Web/Native | Sponsored ads | Play 10 songs | Foreground ad break shows | Host never mounted; breaks skipped | `MusicSponsoredBreakHost` / `MusicAdBreakHost` orphaned | `MusicSponsoredBreak.tsx`, `_layout.tsx`, `App` | Mount host at app root | S | Broken monetization UX |

### P1 — High

| ID | Issue | Status |
|---|---|---|
| MUSIC-P1-001 | Admin Music UI visible to guests | **FAIL** UX auth |
| MUSIC-P1-002 | No adaptive streaming / transcoding | Architectural limit |
| MUSIC-P1-003 | Artist follow localStorage dual-source | Sync bugs |
| MUSIC-P1-004 | Native ad-break unit test failing (`count before silence gate`) | **FAIL** |
| MUSIC-P1-005 | Upload resume on flaky networks | **NOT TESTED** / likely weak |
| MUSIC-P1-006 | Default `copyright_status='verified'` on inserts | Legal overclaim |
| MUSIC-P1-007 | Playlist/track duration “0:00” on player hero | Data quality (**observed**) |
| MUSIC-P1-008 | Admin UI calls `GET /api/admin/music` + `/stats` — **routes missing** | **FAIL** (dashboard list/stats broken) |
| MUSIC-P1-009 | Artist upload comment says “pending review” but auto-`is_active=TRUE` | Moderation bypass |
| MUSIC-P1-010 | Impression/CPM pipeline documented but ingest route missing (dead buffer) | Monetization incomplete |
| MUSIC-P1-011 | Native missing `/music/earnings` + `/music/play/:id` deep-link screen | Parity gap vs web |
| MUSIC-P1-012 | Standalone `/music/upload` orphaned (in-page UploadView is real path) | Duplicate/dead route |
| MUSIC-P1-013 | Public `GET /music/diagnose` reveals Wasabi config presence | Info disclosure |

### P2 — Medium

| ID | Issue |
|---|---|
| MUSIC-P2-001 | Mini player title truncation |
| MUSIC-P2-002 | New Releases title ellipsis / missing play overlay inconsistency |
| MUSIC-P2-003 | Premium banner “Free” CTA while commerce off |
| MUSIC-P2-004 | Stream hotlink risk |
| MUSIC-P2-005 | No first-class Album entity |
| MUSIC-P2-006 | Admin metric label truncation (“Confirmed Re…”) |

### P3 — Low

| ID | Issue |
|---|---|
| MUSIC-P3-001 | Missing i18n keys in admin chrome (console) |
| MUSIC-P3-002 | Dev-only sponsored preview route hygiene |
| MUSIC-P3-003 | Duplicate title blocks on player view |

**Counts:** P0 = **5** · P1 = **13** · P2 = **6** · P3 = **3**

---

## R. Professional Feature Recommendations

**Preserve:** Wasabi upload proxy, Range streaming, single-session players, likes/comments, curated admin playlists, commerce kill-switch, Music-owned tab bar on native.

**Must fix before public music launch:** Report workflow, listener playlists (or explicitly scope Music as “radio + likes only”), physical background playback proof, admin UI auth gate, copyright defaults honesty.

**Simplify:** Hide Premium upsell while commerce off; collapse redundant player titles.

**Add later (post-95 roadmap):** HLS ladder, personalized home, albums, lyrics sync, collaborator playlists, IAP digital subs, Crossfade, offline downloads with DRM policy.

**Remove / avoid:** Unauthorized third-party catalog scraping without licenses; any native Wallet/FM Card surface.

---

## S. Screenshots and Recordings

All under `docs/audits/music-ultra-pro-max/screenshots/` and `/opt/cursor/artifacts/`.

| File | Platform | Page | Status |
|---|---|---|---|
| `music-web-home_prodapi_top.png` | Web | Home | **PASS** |
| `music-web-player-after-featured-play_prodapi.png` | Web | Player + mini | **PASS** |
| `music-web-upload.png` | Web | Upload form | **PASS** |
| `music-web-earnings.png` | Web | Earnings | **BLOCKED** (login) |
| `music-web-admin.png` | Web | Admin | **FAIL** (guest chrome) |
| `music-web-public-player_prodapi.png` | Web | Public play | **PASS** |
| `music-web-tab-explore_prodapi.png` | Web | Explore | **PASS** |
| `music-web-tab-library_prodapi.png` | Web | Library | **PASS** |
| `music-web-tab-profile_prodapi.png` | Web | Profile | **PASS** |
| `music-web-search-open_prodapi.png` | Web | Search | **PASS** |
| `music-web-sponsored-ads.png` | Web | Sponsored ads | **PASS** empty |
| `music-web-dev-preview.png` | Web | Dev ad preview | **PASS** |

**Recordings:** Lock Screen / Dynamic Island / Android notification / background — **NOT CAPTURED** (no physical device). Web audio play observed but not saved as video this turn.

**Design references (for redesign brief, not copies):** Spotify Now Playing density; Apple Music mini-player safe-area; SoundCloud upload honesty; Audiomack creator simplicity; YT Music queue clarity.

---

## T. Correction Roadmap (await Super Admin approval)

1. **Wave A (P0):** Report wiring; stream AuthZ/paywall; mount ad-break hosts; listener playlists MVP *or* scope lock; device background + MediaSession plan.  
2. **Wave B (P1):** Implement admin GET list/stats; admin UI auth gate; upload moderation honesty; native earnings/share player parity; copyright default = `unverified`; fix ad-break unit test.  
3. **Wave C (P2–P3):** UI polish, Premium CTA hygiene, album entity, CDN, remove orphan `/music/upload` or link it.  
4. **Wave D:** IAP architecture design (no implementation until approved).

**Target ≥95/100** only after Waves A–B + green physical-device matrix.

---

## U. OTA vs Native Build

| Change type | Delivery |
|---|---|
| Report UI, playlist screens, admin redirect, copy/i18n | OTA possible (JS) |
| Background audio Info.plist / Android FGS / new native audio module | **Native binary** |
| Stripe RN (unrelated Wholesale) | Native binary (other PR) |
| Do **not** start builds without Super Admin approval | Honored |

---

## Scores (methodology)

**Method:** Each score weights only **verified** evidence. Untested critical paths cap the score (cannot exceed 70 if P0 device gates remain BLOCKED). Formula per category: `40% code review + 40% executed tests/screenshots + 20% architectural fitness`, then −10 per open P0 in category.

| Category | Score |
|---|---|
| Functional completeness | **58**/100 |
| UI/UX quality | **71**/100 |
| Audio playback reliability | **52**/100 (web PASS; native MediaSession absent; device BLOCKED) |
| Artist experience | **55**/100 (native earnings absent) |
| Backend reliability | **64**/100 (missing admin GET/stats; dead impressions) |
| Security | **48**/100 (open stream + diagnose + report stub) |
| Performance | **60**/100 (architecture OK; costs unmeasured) |
| Cross-platform parity | **44**/100 |
| **Production readiness** | **54**/100 |

---

## Test Execution Log

| Suite | Result |
|---|---|
| api-server vitest `musicAdBreak`, `musicCommerce`, `musicPlayerUiMode`, `musicPlaylistsPublic` | **12/12 PASS** |
| mobile `node --test` music suites | **36 PASS / 1 FAIL** (sponsored ad silence gate) |
| marketplace vitest music | **NOT TESTED** (vitest binary missing in marketplace filter this env) |
| Web UI screenshots | **PASS** (captured) |
| Physical iOS/Android | **BLOCKED** |
| Postgres integration | **BLOCKED** (no staging `DATABASE_URL`) |
| Stripe/IAP | **NOT TESTED** (commerce off; correct) |

---

## Feature Tally

| Bucket | Approx. |
|---|---|
| Working features (verified) | ~28 |
| Broken features | ~9 (report stub, admin guest UX, ad hosts unmounted, admin GET/stats missing, open stream paywall, ad-break unit, duration 0:00, orphan upload route, dead impressions) |
| Missing essentials vs reference apps | ~14 (user playlists, native MediaSession, native earnings/share player, albums, HLS, IAP, personalization, offline, lyrics sync, etc.) |
| P0 / P1 / P2 / P3 | 5 / 13 / 6 / 3 |

---

## Rollback / Isolation

Audit branch contains **documentation + screenshots only** (no product code changes). Safe to close without merge. Does not modify #444 / #445 / #447.

---

*End of Flexa Music Ultra Pro Max Audit-First Report.*
