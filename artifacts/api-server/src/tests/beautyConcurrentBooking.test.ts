import { describe, expect, it } from "vitest";
import { overlaps } from "../lib/beautySchedule";

/**
 * Concurrent booking race model.
 * Without serialization, two overlapping inserts can both pass a SELECT conflict
 * check. With advisory-lock serialization (production path), the second waiter
 * re-checks after the first commit and must observe SLOT_TAKEN.
 */
class SlotStore {
  private appointments: Array<{ id: number; proId: number; start: Date; end: Date; status: string }> = [];
  private nextId = 1;
  private locks = new Map<number, Promise<void>>();

  async withProLock<T>(proId: number, fn: () => Promise<T>): Promise<T> {
    const prev = this.locks.get(proId) || Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.locks.set(proId, prev.then(() => gate));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  async bookUnsafe(proId: number, start: Date, end: Date): Promise<"ok" | "SLOT_TAKEN"> {
    const conflict = this.appointments.some(
      (a) => a.proId === proId && a.status === "pending_confirmation" && overlaps(start, end, a.start, a.end),
    );
    await new Promise((r) => setTimeout(r, 5));
    if (conflict) return "SLOT_TAKEN";
    this.appointments.push({
      id: this.nextId++,
      proId,
      start,
      end,
      status: "pending_confirmation",
    });
    return "ok";
  }

  async bookSafe(proId: number, start: Date, end: Date): Promise<"ok" | "SLOT_TAKEN"> {
    return this.withProLock(proId, async () => {
      const conflict = this.appointments.some(
        (a) => a.proId === proId && a.status === "pending_confirmation" && overlaps(start, end, a.start, a.end),
      );
      await new Promise((r) => setTimeout(r, 5));
      if (conflict) return "SLOT_TAKEN";
      this.appointments.push({
        id: this.nextId++,
        proId,
        start,
        end,
        status: "pending_confirmation",
      });
      return "ok";
    });
  }

  activeCount(proId: number): number {
    return this.appointments.filter((a) => a.proId === proId && a.status === "pending_confirmation").length;
  }
}

describe("beauty concurrent booking race", () => {
  const start = new Date("2026-07-01T14:00:00.000Z");
  const end = new Date("2026-07-01T15:00:00.000Z");

  it("unsafe path can double-book the same professional slot", async () => {
    const store = new SlotStore();
    const results = await Promise.all([
      store.bookUnsafe(7, start, end),
      store.bookUnsafe(7, start, end),
    ]);
    expect(results.filter((r) => r === "ok").length).toBe(2);
    expect(store.activeCount(7)).toBe(2);
  });

  it("locked path allows only one overlapping booking", async () => {
    const store = new SlotStore();
    const results = await Promise.all([
      store.bookSafe(7, start, end),
      store.bookSafe(7, start, end),
      store.bookSafe(7, start, end),
    ]);
    expect(results.filter((r) => r === "ok")).toEqual(["ok"]);
    expect(results.filter((r) => r === "SLOT_TAKEN")).toHaveLength(2);
    expect(store.activeCount(7)).toBe(1);
  });
});
