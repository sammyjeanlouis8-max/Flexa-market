const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

test("quote, session and intent resolve only the buyer's accepted price for this seller and listing", async () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../../api-server/src/routes/stripeCheckout.ts"), "utf8");
  assert.equal(source.match(/await checkoutUnitPrice\(listing, req.userId, req.body\?\.offerId\)/g)?.length, 3);
  const ast = ts.createSourceFile("stripeCheckout.ts", source, ts.ScriptTarget.Latest);
  const fn = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "checkoutUnitPrice");
  const js = ts.transpile(fn.getText(ast), { target: ts.ScriptTarget.ES2022 });
  const row = { id: 3, listingId: 4, buyerId: 5, sellerId: 6, status: "accepted", amount: 80, counterAmount: 90 };
  const table = Object.fromEntries(Object.keys(row).map(key => [key, key]));
  const db = { select: () => ({ from: () => ({ where: ok => ok ? [row] : [] }) }) };
  const price = new Function("db", "offersTable", "eq", "and", js + "\nreturn checkoutUnitPrice;")(
    db, table, (column, value) => row[column] === value, (...checks) => checks.every(Boolean)
  );
  const listing = { id: 4, sellerId: 6, price: 100 };
  assert.equal(await price(listing, 5), 100);
  assert.equal(await price(listing, 5, 3), 90);
  row.counterAmount = null;
  assert.equal(await price(listing, 5, 3), 80);
  for (const id of [1, "3", -1, 3.5]) assert.equal(await price(listing, 5, id), null);
  assert.equal(await price(listing, 1, 3), null);
  assert.equal(await price({ ...listing, sellerId: 1 }, 5, 3), null);
  assert.equal(await price({ ...listing, id: 1 }, 5, 3), null);
  row.status = "pending";
  assert.equal(await price(listing, 5, 3), null);
});
