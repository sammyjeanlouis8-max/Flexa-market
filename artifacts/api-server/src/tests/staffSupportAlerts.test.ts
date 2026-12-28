import { describe, expect, it } from "vitest";
import { nextSupportAlertBudget } from "../lib/staffSupportAlerts";

describe("staff support alert budget", () => {
  it("allows exactly two pushes across 100 unread requests per recipient", () => {
    let emitted: number | null = null;
    const allowed: boolean[] = [];
    for (let i = 0; i < 100; i++) {
      const next = nextSupportAlertBudget(i > 0, emitted);
      emitted = next.emitted;
      allowed.push(next.allowPush);
    }
    expect(allowed.filter(Boolean)).toHaveLength(2);
    expect(emitted).toBe(2);
  });
  it("does not reset until all relevant notices are read", () => {
    expect(nextSupportAlertBudget(true, 2).allowPush).toBe(false);
    expect(nextSupportAlertBudget(false, 2)).toEqual({ allowPush: true, emitted: 1 });
  });
  it("uses independent budgets for a recipient of a transferred ticket", () => {
    expect(nextSupportAlertBudget(true, 2).allowPush).toBe(false);
    expect(nextSupportAlertBudget(false, null).allowPush).toBe(true);
  });
  it("handles old unread rows conservatively", () => {
    expect(nextSupportAlertBudget(true, null)).toEqual({ allowPush: false, emitted: 2 });
  });
});
