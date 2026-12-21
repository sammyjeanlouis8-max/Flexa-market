import { pool } from "@workspace/db";
import { identityInventory } from "../src/lib/identityInventory";

identityInventory()
  .then((rows) => {
    console.log(JSON.stringify(rows));
    if (rows.some((row) => row.category !== "central_record"))
      process.exitCode = 2;
  })
  .catch(() => {
    console.error(
      "Identity inventory unavailable. Check read permissions and schema.",
    );
    process.exitCode = 1;
  })
  .finally(() => pool.end());
