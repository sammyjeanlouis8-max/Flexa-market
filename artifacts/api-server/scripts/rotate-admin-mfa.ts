import { pool } from "@workspace/db";
import { inspectMfaKeys, rotateMfaBatch } from "../src/lib/adminMfa";

async function run() {
  const mode = process.argv[2] ?? "--check";
  if (!["--check", "--apply"].includes(mode) || process.argv.length > 3)
    throw Error();
  const before = await inspectMfaKeys();
  console.log("MFA key inventory", before);
  if (mode === "--check") {
    if (before.previous || before.legacy) process.exitCode = 2;
    return;
  }
  let count = 0;
  for (;;) {
    const changed = await rotateMfaBatch();
    count += changed;
    if (!changed) break;
  }
  const after = await inspectMfaKeys();
  if (
    after.legacy ||
    after.previous ||
    after.current !== before.current + before.legacy + before.previous
  )
    throw Error();
  console.log("MFA enrollment rows rewrapped", count);
}
run()
  .catch(() => {
    console.error(
      "MFA rewrap stopped. Check key availability, schema and restricted database access.",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
