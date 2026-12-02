# Flexa Market — Performance Report

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf` · **Date:** 2026-12-01 (America/New_York)

## Measured in this run

No production load test or device profiling executed. Latency/memory numbers are not fabricated.

## Code-level observations

- Home promo strip queries and hard-caps two cards
- Boost random-video supports hardExclude of frequency-capped creatives
- Admin action queue SQL-scoped pagination on main
- Large offset pagination remains a monitoring risk on some list endpoints

Profile staging with representative datasets before claiming SLOs.
