# Wholesale reliability audit — 2026-12-21

Scope: Wholesale only. Base: main at 48b8186aac5423c3ec28e1a099c12c53de61c952.
Open PR #825 touches three native Wholesale home/PDP/shell files; none are changed here.
No Beauty files, checkout/payment rules, production data, OTA, build or deployment changes.

## Confirmed by source inspection
- Web search requested 80 results although API limits pages to 50. It discarded
  server pagination and filtered city, supplier, warehouse, price, MOQ and stock
  locally, potentially missing matches later in the catalog.
- Native search did not begin when selecting filters before a keyword submission;
  route parameters also only initialized the screen once.
- Web country selection could suggest a country different from a regular
  authenticated buyer's server-enforced profile country.
- Web gallery intercepted arrow keys outside the gallery and could retain an
  out-of-range photo index if the photo list shrank.

## Changes
- Web search uses server-side filters, 40-item pages, load more, deduplication,
  query cancellation, scoped cache keys, retry and empty-page skipping.
- API adds supplier and warehouse name filters using parameterized escaped ILIKE
  predicates, after the existing country/visibility restrictions and before paging.
- Native search starts on filter changes and handles route parameter updates.
- Web buyer country dropdown reflects the locked profile country; guest and staff
  selection remains available. Existing server authorization remains unchanged.
- Web gallery bounds the index, closes an empty fullscreen gallery and scopes
  inline arrow-key handling to the focused pager.
- New dependency-free web search regression tests run in the Wholesale CI workflow.

## Local verification
- 23/23 Node tests passed (5 new mocked fetch tests, 4 native layout/stock helper
  tests and 14 existing source/static checks).
- `node scripts/wholesale-regression.cjs`: all checks passed.
- `git diff --check`: passed.
- Mocked fetch tests verify request serialization, empty intermediate pages,
  non-progressing cursor protection, invalid response errors and owner country handling.

## Release gate / outstanding validation
This is a bounded reliability patch, not certification of the entire module.
Full TypeScript, lint, PostgreSQL integration, browser UI and device tests have
not run locally. Validate the SQL against CI's disposable PostgreSQL and run the
full PR checks. Test authenticated owner/admin/buyer and guest flows for Haiti,
USA and Dominican Republic; test multiple pages, combined filters, country
switches, native search, photo swipe/zoom/back, seller/dashboard routes and chat.
No authentic post-fix device/browser screenshot was captured. Category imagery,
full locale parity, seller/admin workflows and real device builds remain unaudited.
Keep this PR in draft until the outstanding checks are completed.
