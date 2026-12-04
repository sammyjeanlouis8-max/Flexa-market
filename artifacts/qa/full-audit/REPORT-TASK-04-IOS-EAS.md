# Task 4 — iOS TestFlight build

**Metro-validated mobile code:** `f48403df`  
**EAS upload tip:** `0ad258ad`

**Failed attempt on `f0615414`:** build `3c4a50db-efc5-40e8-a113-c5cc3b903e21` — Bundle JavaScript (missing module libs/assets)  
**Fix:** commit `f48403df` — missing libs/components/assets  
**Retry:** `e65d5491-285a-4883-87cb-75e6b88c2b36`  
Logs: https://expo.dev/accounts/muelsa89/projects/mobile/builds/e65d5491-285a-4883-87cb-75e6b88c2b36

## Submit / TestFlight notes
- `eas.json` submit.production lacks `ascAppId`; prior `--auto-submit` failed for that reason
- ASC Team D782MM56VY; bundle `com.flexamarket.mobile`
- Manual TestFlight submit may be required after IPA finishes
