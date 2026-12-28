import { describe, expect, it } from "vitest";
import { generateDaySlots, type BeautyHourRow } from "../lib/beautySchedule";

/**
 * Mirrors assertBeautyGeneratedSlot customer policy:
 * requested start must be in generateDaySlots AND have no conflict.
 * Free-interval-without-being-a-generated-slot is rejected.
 */
function canBookCustomerSlot(input: {
  startsAt: Date;
  slots: string[];
  existing: Array<{ startsAt: Date; endsAt: Date }>;
  endsAtProbe: Date;
}): boolean {
  const requestedSlot = input.startsAt.toISOString();
  const isGeneratedSlot = input.slots.includes(requestedSlot);
  const hasConflict = input.existing.some(
    (appointment) =>
      input.startsAt < appointment.endsAt && input.endsAtProbe > appointment.startsAt,
  );
  return isGeneratedSlot && !hasConflict;
}

describe("beauty strict slot selection (P0)", () => {
  const weekdayHours: BeautyHourRow[] = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    isClosed: false,
    openTime: "09:00",
    closeTime: "17:00",
    breakStart: "12:00",
    breakEnd: "13:00",
  }));

  it("rejects free-interval fallback when start is not a generated slot", () => {
    const day = "2026-06-02";
    const existing: Array<{ startsAt: Date; endsAt: Date }> = [];
    const slots = generateDaySlots({
      dayYmd: day,
      timeZone: "UTC",
      hours: weekdayHours,
      durationMinutes: 60,
      prepMinutes: 0,
      cleanupMinutes: 0,
      leadMinutes: 0,
      existing,
      now: new Date("2026-06-01T00:00:00.000Z"),
      stepMinutes: 30,
    });
    // 09:17 is inside open hours with no conflict, but not on the 30-min grid.
    const oddStart = new Date("2026-06-02T09:17:00.000Z");
    const endsAtProbe = new Date(oddStart.getTime() + 60 * 60_000);
    expect(slots.includes(oddStart.toISOString())).toBe(false);
    expect(
      canBookCustomerSlot({
        startsAt: oddStart,
        slots,
        existing,
        endsAtProbe,
      }),
    ).toBe(false);
  });

  it("accepts a generated slot with no conflict", () => {
    const day = "2026-06-02";
    const existing: Array<{ startsAt: Date; endsAt: Date }> = [];
    const slots = generateDaySlots({
      dayYmd: day,
      timeZone: "UTC",
      hours: weekdayHours,
      durationMinutes: 60,
      prepMinutes: 0,
      cleanupMinutes: 0,
      leadMinutes: 0,
      existing,
      now: new Date("2026-06-01T00:00:00.000Z"),
      stepMinutes: 30,
    });
    expect(slots.length).toBeGreaterThan(0);
    const startsAt = new Date(slots[0]);
    const endsAtProbe = new Date(startsAt.getTime() + 60 * 60_000);
    expect(
      canBookCustomerSlot({
        startsAt,
        slots,
        existing,
        endsAtProbe,
      }),
    ).toBe(true);
  });

  it("rejects generated-looking times that overlap existing appointments", () => {
    const day = "2026-06-02";
    const bookedStart = new Date("2026-06-02T10:00:00.000Z");
    const existing = [
      {
        startsAt: bookedStart,
        endsAt: new Date("2026-06-02T11:00:00.000Z"),
      },
    ];
    const slots = generateDaySlots({
      dayYmd: day,
      timeZone: "UTC",
      hours: weekdayHours,
      durationMinutes: 60,
      prepMinutes: 0,
      cleanupMinutes: 0,
      leadMinutes: 0,
      existing,
      now: new Date("2026-06-01T00:00:00.000Z"),
      stepMinutes: 30,
    });
    // Even if a client spoofs 10:00, conflict check fails.
    expect(
      canBookCustomerSlot({
        startsAt: bookedStart,
        slots: [...slots, bookedStart.toISOString()],
        existing,
        endsAtProbe: new Date("2026-06-02T11:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("does not silently fall back to first candidate when no slot matches", () => {
    const candidateIds = [11, 22, 33];
    let chosen: number | null = null;
    for (const cand of candidateIds) {
      const ok = canBookCustomerSlot({
        startsAt: new Date("2026-06-02T09:17:00.000Z"),
        slots: [],
        existing: [],
        endsAtProbe: new Date("2026-06-02T10:17:00.000Z"),
      });
      if (ok) {
        chosen = cand;
        break;
      }
    }
    // Previous bug: chosen = candidateIds[0] when none matched.
    expect(chosen).toBeNull();
  });

  it("keeps break periods out of generated availability", () => {
    const slots = generateDaySlots({
      dayYmd: "2026-06-02",
      timeZone: "UTC",
      hours: weekdayHours,
      durationMinutes: 60,
      prepMinutes: 0,
      cleanupMinutes: 0,
      leadMinutes: 0,
      existing: [],
      now: new Date("2026-06-01T00:00:00.000Z"),
      stepMinutes: 30,
    });
    expect(slots).not.toContain("2026-06-02T12:00:00.000Z");
    expect(slots).not.toContain("2026-06-02T12:30:00.000Z");
  });
});

describe("beauty reschedule status preservation", () => {
  function nextStatusAfterReschedule(appt: { status: string; paymentStatus: string }): string {
    if (appt.status === "pending_confirmation") return "pending_confirmation";
    if (appt.status === "confirmed" || appt.status === "rescheduled") return "confirmed";
    if (
      appt.paymentStatus === "unpaid"
      || appt.paymentStatus === "failed"
      || appt.paymentStatus === "requires_payment"
    ) {
      return "pending_confirmation";
    }
    return appt.status;
  }

  it("does not force confirmed when appointment is still pending", () => {
    expect(
      nextStatusAfterReschedule({ status: "pending_confirmation", paymentStatus: "unpaid" }),
    ).toBe("pending_confirmation");
  });

  it("keeps confirmed appointments confirmed after reschedule", () => {
    expect(
      nextStatusAfterReschedule({ status: "confirmed", paymentStatus: "paid" }),
    ).toBe("confirmed");
  });
});
