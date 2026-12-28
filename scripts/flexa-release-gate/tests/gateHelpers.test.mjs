import test from "node:test";
import assert from "node:assert/strict";
import { findingBlocksRelease } from "../lib/types.mjs";
import { summarize } from "../lib/report.mjs";

test("FAIL always blocks unless blocksRelease=false", () => {
  assert.equal(
    findingBlocksRelease(
      { id: "a", title: "t", status: "FAIL", severity: "low", category: "x", evidence: "e" },
      new Set(),
    ),
    true,
  );
  assert.equal(
    findingBlocksRelease(
      {
        id: "b",
        title: "t",
        status: "FAIL",
        severity: "low",
        category: "x",
        evidence: "e",
        blocksRelease: false,
      },
      new Set(),
    ),
    false,
  );
});

test("MANUAL_REVIEW critical blocks until approved", () => {
  const f = {
    id: "store.asc_privacy_nutrition",
    title: "ASC",
    status: "MANUAL_REVIEW",
    severity: "critical",
    category: "store",
    evidence: "e",
    blocksRelease: true,
  };
  assert.equal(findingBlocksRelease(f, new Set()), true);
  assert.equal(findingBlocksRelease(f, new Set(["store.asc_privacy_nutrition"])), false);
});

test("summarize READY only without blockers", () => {
  const findings = [
    { id: "1", title: "ok", status: "PASS", severity: "info", category: "t", evidence: "e" },
    {
      id: "2",
      title: "manual",
      status: "MANUAL_REVIEW",
      severity: "low",
      category: "t",
      evidence: "e",
      blocksRelease: false,
    },
  ];
  const { finalStatus } = summarize(findings, new Set());
  assert.equal(finalStatus, "READY");
});
