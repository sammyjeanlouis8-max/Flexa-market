# PR 816 deployment hold

## Baseline and controls

The [read-only App Platform check](https://github.com/sammyjeanlouis8-max/Flexa-market/actions/runs/50654996022) returned HTTP 200 before either workflow was disabled. The app reported an active deployment, no pending deployment, and both components below. The linked run records the active deployment ID and update time. The check excludes credentials and application environment variables.

| Component | Source | Original deploy_on_push | Last verified state |
| --- | --- | --- | --- |
| flexa-market | main | true | true |
| flexa-market2 | main | true | true |

The GitHub workflows deploy.yml and eas-update-preview.yml were active. Both now have state disabled_manually. The first would force a production deployment on every main push. The second would publish a preview OTA on relevant main changes, including the lockfile. Keep both disabled until the owner explicitly authorizes reactivation. Neither workflow controls App Platform's own push listeners.

**Hold the merge.** The [App Platform update request](https://github.com/digitalocean/openapi/blob/main/specification/resources/apps/models/apps_update_app_request.yml) can keep existing source versions but does not guarantee that changing the spec will avoid a deployment. No write was made to the app. Require a provider-confirmed, non-deploying pause for both components. Verify both flags are false, the same active deployment ID is serving traffic, there is no pending deployment and both GitHub workflows are still disabled. Recheck against the latest main and PR head before any merge. Never use a deployment or a rollback as a test of the hold.

## Security fixes

The root pnpm overrides target affected ranges. The workspace catalog also requires the patched Vite release. The committed lockfile resolves patched packages across direct and transitive paths.

| Advisory | Dependency change | Reason |
| --- | --- | --- |
| [GHSA-jqcg-44mw-7w3h](https://github.com/advisories/GHSA-jqcg-44mw-7w3h) | proxy-addr 2.0.7 → 2.0.8 | Express proxy trust could classify IPv4-mapped IPv6 addresses incorrectly, allowing spoofed client IPs. |
| [GHSA-pqg4-j6r4-53mv](https://github.com/advisories/GHSA-pqg4-j6r4-53mv) | shell-quote 1.10.0 → 1.11.0 | The quoting routine could mishandle line breaks following comment tokens, permitting command injection. |
| [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | cross-spawn 7.0.6 → 7.1.0 | Windows batch-file argument handling could permit command injection. |
| [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) | Vite 7.3.5 → 7.3.8 | The full workspace audit also found a critical issue in network-exposed development servers. |

After frozen installation, pnpm audit reported 0 critical, 127 high, 72 moderate and 14 low. Production dependencies reported 0 critical, 122 high, 63 moderate and 12 low. Both unfiltered audits returned 1 for remaining findings. The critical threshold returned 0. These are package advisory results. Review remaining findings for exposure and treat application-level security separately.

## Payment controls and recovery

Leave MARKET_DIRECT_CHECKOUT_ENABLED unset or false. The server requires the literal value true plus the existing country, seller and tax approvals for new marketplace Direct Charges. A pause blocks new quotes, replay of existing quotes and payment initiation. Continue accepting authenticated webhooks and reconciling existing transactions. The switch cannot cancel hosted sessions already issued by Stripe. Do not change production credentials, commission rules, existing records or Flexa Music settings.

Retain the [legacy cutover and rollback controls](legacy-cutover.md). Validate the five legacy paths with real supported client versions and approved scenarios before rollout. A local cold restore does not establish DigitalOcean backup recovery. Verify Stripe in a sandbox, Wasabi privacy, isolated managed restore, Apple credentials, physical device flows, runtime compatibility and privacy declarations before release. No production release or EAS build is authorized.
