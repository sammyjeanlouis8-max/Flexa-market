# PR 818 verification without a release

Use the audited [read-only job](../../.github/workflows/restaurant-readonly.yml) on the current PR head. It checks no code out, has no GitHub write permissions and never runs the optional sandbox script. Review workflow changes and restrict repository write access before granting secrets. Repository secrets can be referenced from other workflows by writers. Where repository-wide trust is unacceptable, keep credentials out of GitHub pending an approved restricted runner or protected environment integration. Environment-only secrets are unavailable to this job. Never paste values into tickets, PR text, chat, command arguments, logs or screenshots.

## Configure Actions

In [Actions secrets and variables](https://github.com/sammyjeanlouis8-max/Flexa-market/settings/secrets/actions), a repository administrator should choose **Secrets → New repository secret** for each secret and **Variables → New repository variable** for each variable. Retain working values. Use short-lived or dedicated least-privilege access. Do not overwrite credentials shared with other workflows. Review organization secrets and the legacy aliases in the workflow if rotating.

|Name|Type|Source and permissions|
|---|---|---|
|DO_API_TOKEN|Secret|Existing DigitalOcean team token. App read (`app:read`) for the active deployment and spec. No write permissions needed.|
|DO_APP_ID|Variable|App Platform → app → Settings. UUID of the app containing both services. Confirm the workflow default before relying on it.|
|NEON_DATABASE_HOST|Variable|The exact **direct** hostname from Neon Connect with pooling off, without a scheme, port or path.|
|NEON_DATABASE_NAME|Variable|Exact database selected on the production branch.|
|NEON_PROJECT_ID|Variable|Project ID from Neon project settings.|
|NEON_READ_API_KEY|Secret|Only if an approved read-only identity is available for GET endpoint and branch metadata. Never use a personal, admin or write-capable API key. Otherwise leave unset and keep the recovery gate blocked.|
|RESTAURANT_READONLY_DATABASE_URL|Secret|Dedicated PostgreSQL login described below. Never copy the service's writable DATABASE_URL into Actions.|

|STRIPE_TEST_SECRET_KEY|Secret|Stripe sandbox → Developers or Workbench → API keys. Restricted test key with Balance read for GET /v1/balance. Only rk_test_ or sk_test_ prefixes accepted.|
|WASABI_ACCESS_KEY and WASABI_SECRET_KEY|Two secrets|Wasabi IAM user restricted to s3:ListBucket on arn:aws:s3:::BUCKET with StringEquals on s3:prefix set to qa/restaurant/pr-818/. No object reads or writes required in Actions.|
|WASABI_BUCKET_NAME and WASABI_REGION|Two variables|Exact bucket name and region from Wasabi Buckets → bucket details. The workflow prioritizes same-name secrets. Confirm the region explicitly.|

## Neon PostgreSQL in production

1. Treat an exposed login as compromised. Notify the authorized database operator immediately, restrict access to the disclosure, review connection logs and identify every consumer. Coordinate urgent replacement using a separate least-privilege application login, validate it privately, switch encrypted runtime settings under a controlled release, revoke the exposed credential and terminate its old sessions. Never reuse the old password during rollback. An App Platform edit can deploy. Do not change credentials through the PR or print the app URL.
2. Compare the API deployment and Neon endpoint privately. Match host (ignore only the first label's trailing `-pooler`), port 5432, branch and database. Do not use the DigitalOcean cluster's credentials, backups or CA for Neon. A masked App Platform URL remains unresolved. Never expose it to pass a check.
3. Verify the actual production branch's restore history, recovery objectives and last successful restore exercise. The workflow reads only Neon metadata via GET. An earliest restorable timestamp alone cannot attest to successful recovery. No project creation, restore, endpoint activation for testing, migrations or changes to network policy are authorized here.
4. Ask an authorized Neon database operator to provision a dedicated PostgreSQL login named `flexa_readonly` using SQL on the intended branch with only CONNECT and normal system catalog access. Avoid console-created roles that inherit elevated Neon memberships. Do not grant table access or membership in neon_superuser. Verify effective privileges including inherited and PUBLIC grants, schema creation and SECURITY DEFINER functions before storing credentials. Do not change shared PUBLIC grants for this probe.
5. Save the dedicated URI as `RESTAURANT_READONLY_DATABASE_URL` only in a trusted Actions scope. Use `postgresql://flexa_readonly:PERCENT_ENCODED_PASSWORD@DIRECT_HOST:5432/DATABASE?sslmode=verify-full&channel_binding=require`. The workflow pins the direct hostname and database independently and uses public CA roots, hostname verification, required channel binding and a read-only transaction. It never sends the API password. A read-only session cannot itself guarantee an unprivileged login.
6. Verify the audited branch workflow and select **Re-run all jobs** on **Restaurant provider verification (read only)** after configuration. Leave debug logging disabled. Treat any unverified deployment binding, recovery window, unauthorized grants or failed TLS check as blocking. Automatic deployment controls and other provider reviews remain independent.

## Separate sandbox checks

Use a trusted isolated workstation, Python 3 and a current AWS CLI v2. Inject secrets through a secure process environment from a password manager. Keep production configuration absent. The following commands intentionally create sandbox records and one retained synthetic PNG. Never run them against live systems. They are independent of the push workflow.

- For `python3 scripts/restaurant-sandbox.py stripe-test-only` use a separate STRIPE_TEST_SECRET_KEY in an isolated Stripe sandbox with Payment Intents read/write and Refunds write (Charges write where grouped). Ensure no event destinations point at production. The fixed one-dollar processor fixture checks a decline, success, idempotent replay and full refund. It sets no commission. Inspect test history after interruption before repeating.
- End-to-end checkout still requires an isolated API using a disposable local database and matching sandbox STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY and STRIPE_WEBHOOK_SECRET. Use the signing secret for the exact test destination or Stripe CLI listener forwarding to /api/stripe/webhook. Never reuse production whsec values. Confirm cart totals, currencies, pickup, restaurant delivery, approved commissions, successful and declined payments, refund reconciliation and replay with exactly one ledger effect. The local raw-body test verifies signature rejection and duplicate handling with mocked persistence. It cannot attest to provider delivery.
- For `python3 scripts/restaurant-sandbox.py wasabi-retain-test-image` supply WASABI_REGION, WASABI_BUCKET_NAME, WASABI_ACCESS_KEY and WASABI_SECRET_KEY for an existing private QA location. Grant only s3:PutObject and s3:GetObject on arn:aws:s3:::BUCKET/qa/restaurant/pr-818/*. No delete or ACL grant. The script requires conditional creation, compares signed retrieval byte-for-byte and requires anonymous GET denial. If unsupported, stop. It leaves the unique test object in place. Run only when retention and any storage cost are approved.
- Clear the shell environment after use and revoke temporary credentials. Do not place sandbox write credentials in the push job.

## Production hold

Review [the two service responsibilities, suspension procedure and four manual gates](PROVIDER-REVIEW.md). Require confirmation from DigitalOcean that pausing both main listeners will not enqueue a deployment, plus separate owner authorization before editing. Do not assume a disabled GitHub workflow pauses App Platform. Keep the release blocked until production evidence and reviews are complete. No database reset, media cleanup, OTA or deployment is part of this procedure.
