# P0 — Push notification cross-account isolation

**Status:** Code fix landed on branch `cursor/push-cross-account-isolation-7a91`.  
**Physical iOS/Android device validation:** **NOT RUN** in this environment — do **not** mark resolved until confirmed on hardware.

## Confirmed production issue

1. Log in with Account A  
2. Log out of Account A  
3. Log in with Account B on the same device  
4. Send a message from B → A  
5. **Bug:** The device still receives pushes intended for Account A  

## Root cause

On `main`, logout / account switch cleared JWT storage only. Expo / APNs / web-push token rows in `expo_push_tokens` (and web `push_subscriptions`) remained bound to Account A. The OS delivered those pushes to the same installation while Account B was signed in.

Contributing gaps:

- Clients never called `DELETE /api/push/expo-token` on logout  
- Registration sent `deviceId: null` (no install-scoped transfer)  
- Server `deleteExpoPushToken(userId, token)` ignored `userId` ownership  
- No `intendedUserId` stamp / client deep-link guard  
- Local badges / delivered notifications not cleared on logout  

A prior harden attempt lived only on open PR #177 (`cursor/native-push-harden-09ff`) and was never merged into `main`.

## Corrections (this branch)

| Layer | Change |
|-------|--------|
| Native AuthContext | Unregister before logout / account switch / 401; clear local push state |
| `pushPrep` / `pushDevice` | Stable install UUID, register with `deviceId`, offline pending flag, badge/tray clear |
| PushBootstrap | Refuse deep links when logged out or `intendedUserId` ≠ active user |
| WebView `App.tsx` | Register with `deviceId` (no longer `null`) |
| Marketplace auth + `useExpoPushToken` | `disablePush` + Expo/APNs DELETE on logout; deviceId on register |
| Server `upsertExpoPushToken` | Retire other accounts’ tokens for same `deviceId`; unique token still transfers owner |
| Server `deleteExpoPushToken` | Ownership-checked delete by `token` and/or `deviceId` |
| Server send paths | Revalidate ownership before Expo/APNs/web dispatch; stamp `intendedUserId` |
| Messages | `channelId: flexa-messages` + `intendedUserId` |
| Migration | `expo_push_tokens_device_id_idx` |
| Modules | Market / Restaurant / Wholesale / Beauty / Services / Autoparts / Boost / orders / support share this pipeline — no separate token stores |

## Guarantees

- Account B must not receive **newly dispatched** private pushes for Account A after A’s token association is removed or transferred  
- Account A’s **other devices** keep their own `deviceId` rows  
- Offline logout: local clear always; server DELETE best-effort; next login upsert transfers via `deviceId`  
- Client filtering is defense-in-depth only — server ownership is authoritative  

## Platform limits (honest)

APNs/FCM may still surface notifications already accepted by the OS before deregistration. Logout clears the local notification tray/badge when the app can run; previously queued platform deliveries cannot be recalled from the server.

## Tests executed

See PR body / CI — automated contract tests only unless a later commit records device evidence.

## Do not

- Merge / deploy without explicit authorization  
- Claim physical-device pass without iOS + Android evidence  
