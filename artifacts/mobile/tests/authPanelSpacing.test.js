const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

test("authentication card leaves the brand text visible on short phones and with keyboard", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/auth/AuthShell.tsx"), "utf8");
  const expression = name => source.match(new RegExp("const " + name + " = ([^;]+);"))[1];
  const layout = new Function("isWide", "shortViewport", "compactBrand",
    "const brandPadBottom = " + expression("brandPadBottom") + ";" +
    "const formOverlapY = " + expression("formOverlapY") + ";" +
    "return { gap: brandPadBottom + formOverlapY, overlap: -formOverlapY }");
  for (const short of [false, true]) {
    for (const keyboard of [false, true]) {
      const result = layout(false, short, keyboard);
      assert.ok(result.gap >= 8);
      assert.ok(result.overlap >= 0 && result.overlap <= 22);
    }
  }
});
