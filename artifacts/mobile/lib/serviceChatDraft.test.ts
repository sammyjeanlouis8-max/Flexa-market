import assert from "node:assert/strict";
import { stageServiceDraft, takeServiceDraft } from "./serviceChatDraft.ts";
stageServiceDraft(1, 9, "  my instructions  ");
assert.equal(takeServiceDraft(1, 8), "");
assert.equal(takeServiceDraft(1, 9), "my instructions");
assert.equal(takeServiceDraft(1, 9), "");
stageServiceDraft(1, 9, "private");
assert.equal(takeServiceDraft(2, 9), "");
assert.equal(takeServiceDraft(1, 9), "");
stageServiceDraft(1, 9, "old");
const now = Date.now;
try {
  Date.now = () => now() + 31000;
  assert.equal(takeServiceDraft(1, 9), "");
} finally {
  Date.now = now;
}
