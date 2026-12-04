# REPORT #2 — Wallet removal

## Access points discovered → removed
Drawer Wallet/Promo, Profile Wallet, Settings payments balance+links, Help wallet articles, FlexaBot/nativePath wallet URLs, push/in-app notification wallet hrefs, cart `paymentMethod:wallet`, Buy Now wallet checkout, boost wallet charge, wallet-transfer Wholesale bridge, agents/BNPL/FM Card/cashout screens.

## Files corrected (this + prior #365 commit)
`WalletUnavailable.tsx`, `wallet*.tsx`, `bnpl.tsx`, `agents.tsx`, `flex-card-repay.tsx`, `checkout.tsx`, `AppDrawer.tsx`, `settings/payments.tsx`, `nativePath.ts`, `notificationsApi.ts`, `boost.tsx`, `boost-video.tsx`, …

## Remaining Wallet references (intentional)
| Location | Purpose |
| --- | --- |
| `lib/walletApi.ts`, `lib/checkoutApi.ts` helpers | Website/API parity helpers; **not** called by consumer wallet screens |
| Flexa Control `/admin/*` | Staff ops (MonCash/transactions) — not consumer Wallet UX |
| Backend / website | Preserved by mandate |

## Regression
`node artifacts/mobile/tests/walletRemovalNative.test.js` → **PASS**

## Platform evidence
| Platform | Result |
| --- | --- |
| Android runtime | **BLOCKED** — no emulator run this turn; static regression only. Prior EAS queue build is **pre-wallet-removal** — not valid proof. |
| iOS runtime | **BLOCKED** — no Mac/Xcode |

**Final status:** CORRECTED BUT TESTING BLOCKED
