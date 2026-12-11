const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value: Date): boolean {
  return Number.isFinite(value.getTime());
}

/**
 * Campaign start keeps the real launch time.
 * A date-only start on today (or earlier) begins now.
 * A future date-only start begins at the start of that UTC date.
 * A value that includes a time is used as that instant.
 */
export function resolveBoostCampaignStart(startDate: string, now = new Date()): Date {
  const raw = startDate.trim();
  if (!raw) return now;
  if (!DATE_ONLY.test(raw)) {
    const parsed = new Date(raw);
    return validDate(parsed) ? parsed : now;
  }
  const today = now.toISOString().slice(0, 10);
  if (raw <= today) return now;
  return new Date(`${raw}T00:00:00.000Z`);
}

/**
 * Campaign end keeps both the finish date and the finish time.
 * A date-only end means the campaign lasts `days` full days from its start,
 * so it ends on that date at the same clock time instead of at midnight.
 * A value that includes a time ends at that exact instant.
 */
export function resolveBoostCampaignEnd(
  endDate: string,
  startsAt: Date,
  days: number,
): Date {
  const raw = endDate.trim();
  if (raw && !DATE_ONLY.test(raw)) {
    const parsed = new Date(raw);
    if (validDate(parsed)) return parsed;
  }
  const durationDays = Number.isFinite(days) && days > 0 ? days : 1;
  return new Date(startsAt.getTime() + durationDays * 86_400_000);
}
