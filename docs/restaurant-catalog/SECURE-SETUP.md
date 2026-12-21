# PR 818 verification without a release

Use the audited [read-only job](../../.github/workflows/restaurant-readonly.yml) on the current PR head. It checks no code out, has no GitHub write permissions and never runs the optional sandbox script. Review workflow changes and restrict repository write access before granting secrets. Repository secrets can be referenced from other workflows by writers. Where repository-wide trust is unacceptable, keep credentials out of GitHub pending an approved restricted runner or protected environment integration. Environment-only secrets are unavailable to this job. Never paste values into tickets, PR text, chat, command arguments, logs or screenshots.

## Configure Actions

In [Actions secrets and variables](https://github.com/sammyjeanlouis8-max/Flexa-market/settings/secrets/actions), a repository administrator should choose **Secrets → New repository secret** for each secret and **Variables → New repository variable** for each variable. Retain working values. Use short-lived or dedicated least-privilege access. Do not overwrite credentials shared with other workflows. Review organization secrets and the legacy aliases in the workflow if rotating.

|Name|Type|Source and permissions|
|---|---|---|
|DO_API_TOKEN|Secret|Existing DigitalOcean team token. App read and database read (`app:read`, `database:read`), including GET app, cluster, backups and CA. No write permissions needed.|
|DO_APP_ID|Variable|App Platform → app → Settings. UUID of the app containing both services. Confirm the workflow default before relying on it.|
|DO_DATABASE_ID|Variable|UUID from the managed PostgreSQL cluster URL after checking the API binding. Avoid project-name inference.|
|RESTAURANT_READONLY_DATABASE_URL|Secret|Dedicated PostgreSQL login described below. Never copy the service's writable DATABASE_URL into Actions.|
|DATABASE_CA_CERT|Secret|Original multiline PEM for that cluster, including both certificate delimiters.|
|STRIPE_TEST_SECRET_KEY|Secret|Stripe sandbox → Developers or Workbench → API keys. Restricted test key with Balance read for GET /v1/balance. Only rk_test_ or sk_test_ prefixes accepted.|
|WASABI_ACCESS_KEY and WASABI_SECRET_KEY|Two secrets|Wasabi IAM user restricted to s3:ListBucket on arn:aws:s3:::BUCKET with StringEquals on s3:prefix set to qa/restaurant/pr-818/. No object reads or writes required in Actions.|
|WASABI_BUCKET_NAME and WASABI_REGION|Two variables|Exact bucket name and region from Wasabi Buckets → bucket details. The workflow prioritizes same-name secrets. Confirm the region explicitly.|

## Verify the PostgreSQL binding and CA

1. In DigitalOcean App Platform inspect **flexa-market → Settings → Environment Variables**, including app-level inheritance. Compare the effective runtime DATABASE_URL hostname, port and database path privately with Databases → cluster → Connection Details. Confirm the cluster UUID, project, database and recovery window, including last restorable time. If encrypted, use the authorized configuration source or an approved existing runtime session. Never dump the environment. A successful probe to a candidate cluster alone cannot clear the binding. The job can match a visible direct URL or an explicit managed PG binding with cluster_name and db_name. An opaque value stays unresolved. The job also checks that the active deployment matches the configured API database URL and CA settings. A mismatch or an unavailable active specification requires operator verification. Never switch a secret to plaintext for CI.
2. Use an existing dedicated LOGIN with CONNECT on the target database, no privileged memberships, DDL or DML rights, no BYPASSRLS and read-only transactions. The probe reads only PostgreSQL system views. No table grants or production schema changes are required. If the account does not exist, request it from the authorized DBA. Supply `postgresql://USER:PASSWORD@HOST:PORT/DATABASE` using the exact provider FQDN, explicit port and percent-encoded username/password. Omit the query and fragment. A copied DigitalOcean URL may also end in `?sslmode=require` or `?sslmode=verify-full`. The job discards either suffix and rejects all other parameters. The job supplies verify-full, the root certificate and read-only options directly. Use only an authorized network path. Never open a firewall to the internet for hosted CI.
3. Download the cluster **CA certificate** from Connection Details to a private directory outside the checkout. Do not use a leaf certificate, private key or base64 of the PEM. Inspect dates and compare the SHA-256 fingerprint with the cluster CA from a separately authenticated provider source. The workflow independently compares DER bytes with the API and checks server identity before psql. From a trusted terminal with shell tracing off, use the following commands. The URL command prompts privately. Use the same interactive form for other single-line secrets.

```bash
set +x
umask 077
repo=sammyjeanlouis8-max/Flexa-market
ca_file="$HOME/.config/flexa/ca-certificate.crt"
openssl x509 -in "$ca_file" -noout -subject -issuer -dates -fingerprint -sha256
openssl x509 -in "$ca_file" -checkend 0 -noout
gh secret set DATABASE_CA_CERT --repo "$repo" < "$ca_file"
gh secret set RESTAURANT_READONLY_DATABASE_URL --repo "$repo"
```

4. Independently test via a password prompt from an approved host. Replace the uppercase placeholders. Expect the intended database, read-only on and ssl true. Never forward the connection string or query output publicly.

```bash
PGSSLMODE=verify-full PGSSLROOTCERT="$ca_file" PGGSSENCMODE=disable \
PGOPTIONS='-c default_transaction_read_only=on' \
psql -X -W -h HOST -p PORT -U USER -d DATABASE -v ON_ERROR_STOP=1 \
  -c "SELECT current_database(), current_setting('transaction_read_only'), ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()"
```

5. Actions secrets do not configure App Platform. After separate change authorization only, the API needs its existing DATABASE_URL and runtime encrypted DATABASE_CA_CERT containing the matching PEM. Preserve newlines or use literal backslash-n between lines as supported by lib/db/src/connection.ts. Do not set this in frontend builds. Do not save App Platform edits during the hold. Saving can deploy. Recheck actual runtime TLS and CA rotation privately after any authorized change. A settings key alone cannot prove the running process loaded that PEM.
6. In Actions select **Restaurant provider verification (read only)**, verify the branch, audited commit and workflow diff, then **Re-run all jobs** on that run after configuration. No dummy commit or deployment workflow is required. Keep debug logging off. A red check remains blocking. Record only run links, redacted results, backup timestamp and confirmation of the approved restore window. Backup listing alone does not prove restorability.

## Separate sandbox checks

Use a trusted isolated workstation, Python 3 and a current AWS CLI v2. Inject secrets through a secure process environment from a password manager. Keep production configuration absent. The following commands intentionally create sandbox records and one retained synthetic PNG. Never run them against live systems. They are independent of the push workflow.

- For `python3 scripts/restaurant-sandbox.py stripe-test-only` use a separate STRIPE_TEST_SECRET_KEY in an isolated Stripe sandbox with Payment Intents read/write and Refunds write (Charges write where grouped). Ensure no event destinations point at production. The fixed one-dollar processor fixture checks a decline, success, idempotent replay and full refund. It sets no commission. Inspect test history after interruption before repeating.
- End-to-end checkout still requires an isolated API using a disposable local database and matching sandbox STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY and STRIPE_WEBHOOK_SECRET. Use the signing secret for the exact test destination or Stripe CLI listener forwarding to /api/stripe/webhook. Never reuse production whsec values. Confirm cart totals, currencies, pickup, restaurant delivery, approved commissions, successful and declined payments, refund reconciliation and replay with exactly one ledger effect. The local raw-body test verifies signature rejection and duplicate handling with mocked persistence. It cannot attest to provider delivery.
- For `python3 scripts/restaurant-sandbox.py wasabi-retain-test-image` supply WASABI_REGION, WASABI_BUCKET_NAME, WASABI_ACCESS_KEY and WASABI_SECRET_KEY for an existing private QA location. Grant only s3:PutObject and s3:GetObject on arn:aws:s3:::BUCKET/qa/restaurant/pr-818/*. No delete or ACL grant. The script requires conditional creation, compares signed retrieval byte-for-byte and requires anonymous GET denial. If unsupported, stop. It leaves the unique test object in place. Run only when retention and any storage cost are approved.
- Clear the shell environment after use and revoke temporary credentials. Do not place sandbox write credentials in the push job.

## Production hold

Review [the two service responsibilities, suspension procedure and four manual gates](PROVIDER-REVIEW.md). Require confirmation from DigitalOcean that pausing both main listeners will not enqueue a deployment, plus separate owner authorization before editing. Do not assume a disabled GitHub workflow pauses App Platform. Keep the release blocked until production evidence and reviews are complete. No database reset, media cleanup, OTA or deployment is part of this procedure.
