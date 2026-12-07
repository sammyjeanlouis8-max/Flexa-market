# Native iOS / Android E2E prep (NOT executed)

Static inspection and unit quarantine **do not** count as device E2E.

## Preconditions
- TestFlight / preview binary with matching OTA runtime fingerprint
- Android emulator or physical device with store build
- Multi-role secrets (seller/buyer) for purchase + chat flows

## Device-required matrix (batch when hardware available)
| ID | Flow | Platform | Status |
|----|------|----------|--------|
| N-01 | Cold start + OTA apply modal | iOS+Android | NOT_TESTED |
| N-02 | Camera / gallery pick for sell | iOS+Android | NOT_TESTED (hardware) |
| N-03 | Push permission + notification tap | iOS+Android | NOT_TESTED |
| N-04 | Stripe PaymentSheet physical SKU | iOS+Android | NOT_TESTED |
| N-05 | Bluetooth / audio route (music) | iOS+Android | NOT_TESTED |
| N-06 | Wallet UI absent; digital purchase blocked | iOS+Android | NOT_TESTED (device) — static PASS |
| N-07 | Report / Block user | iOS+Android | NOT_TESTED |
| N-08 | Deep link music/listing share | iOS+Android | NOT_TESTED |

## Blocked by
Samuel: device access + role secrets + authorize TestFlight session.
