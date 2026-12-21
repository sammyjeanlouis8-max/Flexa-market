import { pool } from "@workspace/db";
import { rotateMfaBatch } from "../src/lib/adminMfa";

async function run() {
  if (process.argv[2] !== "--apply") throw Error();
  let count = 0;
  for (;;) {
    const changed = await rotateMfaBatch();
    count += changed;
    if (!changed) break;
  }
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
