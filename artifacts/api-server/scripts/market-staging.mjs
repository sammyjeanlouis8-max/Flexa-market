import { legacyCheckoutMigration } from "../src/lib/legacyCheckoutMigration.ts";
// Run with Node 24 from artifacts/api-server. Never accepts a target DB URL.
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const pg = createRequire(
  new URL("../../../lib/db/package.json", import.meta.url),
)("pg");
import { commissionMigration } from "../src/lib/commissionMigration.ts";
import { marketFulfillmentMigration } from "../src/lib/marketFulfillmentMigration.ts";

const root = mkdtempSync(join("/tmp", "market-qa-"));
chmodSync(root, 0o700);
const cwd = fileURLToPath(new URL("../", import.meta.url));
const source = join(root, "source");
const restored = join(root, "restored");
const env = { PATH: process.env.PATH, HOME: root, LANG: "C", TMPDIR: root };
const run = (file, ...args) =>
  execFileSync(file, args, { cwd, env, stdio: "inherit" });
let running;
const start = (dir) => {
  run(
    "pg_ctl",
    "-D",
    dir,
    "-l",
    join(root, "pg.log"),
    "-o",
    `-c listen_addresses='' -c unix_socket_permissions=0700 -k '${root}'`,
    "-w",
    "start",
  );
  running = dir;
};
const stop = () => {
  if (!running) return;
  run("pg_ctl", "-D", running, "-m", "fast", "-w", "stop");
  running = undefined;
};
const connectionString = `postgresql://stage@localhost/postgres?sslmode=disable&host=${encodeURIComponent(root)}`;
async function verify(initial) {
  const client = new pg.Client({ connectionString });
  assert.equal(client.host, root);
  await client.connect();
  try {
    const query = async (text) => (await client.query(text)).rows;
    assert.equal(
      (await query("select inet_server_addr() as addr"))[0].addr,
      null,
    );
    if (initial) {
      await query(`CREATE TABLE users(id int primary key);
        CREATE TABLE listings(id int primary key);
        CREATE TABLE transactions(id int primary key, amount numeric(12,2));
        INSERT INTO users VALUES (1);
        INSERT INTO transactions VALUES(1, 4.25);`);
      const migration =
        commissionMigration +
        marketFulfillmentMigration +
        legacyCheckoutMigration;
      await query("BEGIN");
      await query(migration);
      await query("ROLLBACK");
      assert.equal(
        (await query("SELECT to_regclass('market_fulfillments') AS name"))[0]
          .name,
        null,
      );
      await query(migration);
      await query(migration);
      await query(
        "INSERT INTO market_fulfillment_audit(actor,action) VALUES(1,'restore_probe')",
      );
    }
    assert.deepEqual(await query("SELECT * FROM transactions"), [
      { id: 1, amount: "4.25" },
    ]);
    assert.deepEqual(
      await query("SELECT action FROM market_fulfillment_audit"),
      [{ action: "restore_probe" }],
    );
    assert.deepEqual(
      await query(
        "SELECT country,enabled FROM market_jurisdictions ORDER BY country",
      ),
      ["DO", "HT", "US"].map((country) => ({ country, enabled: false })),
    );
  } finally {
    await client.end();
  }
}

try {
  run(
    "initdb",
    "-D",
    source,
    "-U",
    "stage",
    "--auth-local=trust",
    "--auth-host=reject",
    "--encoding=UTF8",
    "--locale=C",
  );
  start(source);
  await verify(true);
  stop();
  cpSync(source, restored, { recursive: true });
  start(restored);
  await verify(false);
  console.log(
    "PASS migration rollback, repeat application, cold backup restore and legacy fixture",
  );
  execFileSync(
    process.execPath,
    [
      join(cwd, "node_modules/vitest/vitest.mjs"),
      "run",
      "--maxWorkers=1",
      "src/tests/marketSafety.test.ts",
      "src/tests/legacyCheckout.test.ts",
      "src/tests/marketFulfillment.test.ts",
      "src/tests/commissionWebhook.test.ts",
      "src/tests/usSellerPayoutPolicy.test.ts",
      "src/tests/usSellerPayoutRoute.test.ts",
      "src/tests/userIdentityEligibility.smoke.test.ts",
    ],
    {
      cwd,
      stdio: "inherit",
      env: {
        ...env,
        NODE_ENV: "test",
        DATABASE_URL: connectionString,
        STRIPE_CONNECT_MODE: "test",
      },
    },
  );
} finally {
  stop();
  rmSync(root, { recursive: true, force: true });
}
