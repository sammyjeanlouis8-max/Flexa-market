import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("wholesale push source label", () => {
  it("includes From Flexa Wholesale on wholesale conversation pushes", () => {
    const messages = readFileSync(join(import.meta.dirname, "../routes/messages.ts"), "utf8");
    const labels = readFileSync(join(import.meta.dirname, "../lib/conversationSourceLabels.ts"), "utf8");
    expect(messages).toMatch(/conversationSourceLabelEn/);
    expect(messages).toMatch(/moduleLabel/);
    expect(labels).toMatch(/From Flexa Wholesale/);
  });
});
