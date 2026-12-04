# Task 4 — iOS TestFlight build

**Commit:** `f48403df0141777bead90ad0cbd6e8e92e90cb05`  
**Failed attempt on `f0615414`:** build `3c4a50db-efc5-40e8-a113-c5cc3b903e21` — Bundle JavaScript (missing module libs/assets)  
**Fix:** commit `f48403df` — missing libs/components/assets  
**Retry:** new iOS production build kicked from `f48403df0141777bead90ad0cbd6e8e92e90cb05`  

## Submit / TestFlight notes
- `eas.json` submit.production lacks `ascAppId`; prior `--auto-submit` failed for that reason
- ASC Team D782MM56VY; bundle `com.flexamarket.mobile`
- Manual TestFlight submit may be required after IPA finishes
