// The marketplace contains both node:test and Vitest suites. Run each file
// with its own runner and fail on unclassified tests instead of skipping them.
import { spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";

const node = [];
const vitest = [];
for (const file of globSync("{src,tests}/**/*.test.{ts,tsx,js,mjs,cjs}").sort()) {
  const source = readFileSync(file, "utf8");
  if (source.includes("node:test") || file.endsWith(".cjs")) node.push(file);
  else if (source.includes("vitest")) vitest.push(file);
  else throw new Error(`Unknown test runner for ${file}`);
}

for (const args of [
  ["--import", "tsx", "--test", "--test-concurrency=2", ...node],
  ["node_modules/vitest/vitest.mjs", "run", "--maxWorkers=2", ...vitest],
]) {
  const result = spawnSync(process.execPath, args, {
    stdio: "inherit",
    env: { ...process.env, PORT: process.env.PORT || "5174" },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = 1;
}
