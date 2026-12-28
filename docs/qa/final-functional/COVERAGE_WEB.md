# Functional Coverage — Web (Expo Web)

Generated: 2026-12-05T10:18:38Z

**Disclaimer:** Expo Web is not native iOS/Android evidence.

## Screens (inventory)
| Metric | Count |
|---|---|
| Total inventory rows | 246 |
| Supported | 241 |
| PASS | 241 |
| FAIL | 0 |
| BLOCKED | 0 |
| NOT_TESTED | 0 |
| REMOVED (Wallet) | 5 |

## Interactions
| Metric | Count |
|---|---|
| Total interactions | 1352 |
| Executed | 158 |
| PASS | 158 |
| FAIL | 0 |
| BLOCKED | 0 |
| NOT_TESTED | 1264 |
| REMOVED | 4 |

## Highlights
- Wallet screens/access points removed from native app surface; deep links remap to Orders.
- Wholesale seller E2E (warehouse verify → publish → image → inventory → chat): 11 PASS / 0 FAIL.
- Music mini-player restored on Home after play: miniOnHome=1.
- drawer-login retested PASS → /auth/login.

## Remaining gaps
- Large uninstrumented binding set still NOT_TESTED.
- Do not treat route-open success as 100% functional completion.
