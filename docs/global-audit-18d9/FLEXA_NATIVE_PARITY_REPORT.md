# Flexa Market — Native Parity Report

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf` · **Date:** 2026-12-01 (America/New_York)

## Architecture

Expo router app in artifacts/mobile. Preserve authorized hybrid WebView where already required.

## Status

| Surface | Status |
|---------|--------|
| Cart / Stripe checkout | Native; wallet removed |
| Global search tab | Wired to globalSearchApi on main |
| Chat | Native composer/camera/mic paths present |
| Beauty/Services portfolio | Native pickers exist; web portfolio corrected this branch |
| Home promo | Web hard-cap 2 videos; native boosted hero differs intentionally |
| Wallet screen | Non-checkout stub |
| iOS native folder | Present; store builds blocked without certs |

## Real-device testing

Not performed (no device farm / signing credentials).
