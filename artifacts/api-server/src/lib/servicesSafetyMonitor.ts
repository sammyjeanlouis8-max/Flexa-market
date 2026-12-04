/**
 * Continuous Flexa Services safety monitor — runs on API boot via setInterval.
 * Creates idempotent open alerts (one open alert per booking+type).
 */
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import {
  db,
  servicesBookingsTable,
  servicesSafetyAlertsTable,
} from "@workspace/db";
import { logger } from "./logger";

const INTERVAL_MS = 60_000;
const NO_SHOW_GRACE_MS = 30 * 60_000;
const LONG_RUNNING_FACTOR = 1.5;

let started = false;
let timer: ReturnType<typeof setInterval> | null = null;

async function hasOpenAlert(bookingId: number, type: string): Promise<boolean> {
  const [row] = await db.select({ id: servicesSafetyAlertsTable.id })
    .from(servicesSafetyAlertsTable)
    .where(and(
      eq(servicesSafetyAlertsTable.bookingId, bookingId),
      eq(servicesSafetyAlertsTable.type, type),
      inArray(servicesSafetyAlertsTable.status, [
        "open",
        "acknowledged",
        "investigating",
        "escalated",
      ]),
    ))
    .limit(1);
  return !!row;
}

async function createAlertIdempotent(input: {
  bookingId: number;
  type: string;
  severity: string;
  title: string;
  body: string;
  meta?: Record<string, unknown>;
}): Promise<boolean> {
  if (await hasOpenAlert(input.bookingId, input.type)) return false;
  await db.insert(servicesSafetyAlertsTable).values({
    bookingId: input.bookingId,
    type: input.type,
    severity: input.severity,
    title: input.title,
    body: input.body,
    status: "open",
    meta: input.meta ?? {},
  });
  return true;
}

export async function runServicesSafetyMonitorTick(): Promise<{
  overdue: number;
  noShow: number;
  longRunning: number;
  openAlerts: number;
}> {
  const now = new Date();
  let overdue = 0;
  let noShow = 0;
  let longRunning = 0;

  // Overdue: past expected_end_at (or ends_at) still in_progress
  const overdueRows = await db.select({
    id: servicesBookingsTable.id,
    expectedEndAt: servicesBookingsTable.expectedEndAt,
    endsAt: servicesBookingsTable.endsAt,
  }).from(servicesBookingsTable).where(and(
    eq(servicesBookingsTable.status, "in_progress"),
    sql`coalesce(${servicesBookingsTable.expectedEndAt}, ${servicesBookingsTable.endsAt}) < ${now}`,
  )).limit(200);

  for (const row of overdueRows) {
    const created = await createAlertIdempotent({
      bookingId: row.id,
      type: "overdue",
      severity: "high",
      title: `Booking #${row.id} overdue`,
      body: "Service is still in progress past the expected end time.",
      meta: {
        expectedEndAt: (row.expectedEndAt ?? row.endsAt)?.toISOString?.() ?? null,
      },
    });
    if (created) overdue += 1;
  }

  // No-show: confirmed / on_the_way past starts_at + grace
  const graceCutoff = new Date(now.getTime() - NO_SHOW_GRACE_MS);
  const noShowRows = await db.select({
    id: servicesBookingsTable.id,
    startsAt: servicesBookingsTable.startsAt,
    status: servicesBookingsTable.status,
  }).from(servicesBookingsTable).where(and(
    inArray(servicesBookingsTable.status, ["confirmed", "on_the_way"]),
    lt(servicesBookingsTable.startsAt, graceCutoff),
  )).limit(200);

  for (const row of noShowRows) {
    const created = await createAlertIdempotent({
      bookingId: row.id,
      type: "no_show",
      severity: "medium",
      title: `Booking #${row.id} possible no-show`,
      body: `Status is still ${row.status} past start time + grace period.`,
      meta: { startsAt: row.startsAt.toISOString(), status: row.status },
    });
    if (created) noShow += 1;
  }

  // Long-running: in_progress longer than 1.5× scheduled duration
  const inProgress = await db.select({
    id: servicesBookingsTable.id,
    actualStartAt: servicesBookingsTable.actualStartAt,
    arrivedAt: servicesBookingsTable.arrivedAt,
    durationMinutesSnapshot: servicesBookingsTable.durationMinutesSnapshot,
    startsAt: servicesBookingsTable.startsAt,
  }).from(servicesBookingsTable).where(
    eq(servicesBookingsTable.status, "in_progress"),
  ).limit(200);

  for (const row of inProgress) {
    const startedAt = row.actualStartAt ?? row.arrivedAt ?? row.startsAt;
    const durationMs = Math.max(15, row.durationMinutesSnapshot || 60) * 60_000 * LONG_RUNNING_FACTOR;
    if (now.getTime() - startedAt.getTime() < durationMs) continue;
    const created = await createAlertIdempotent({
      bookingId: row.id,
      type: "long_running",
      severity: "medium",
      title: `Booking #${row.id} long-running`,
      body: "Service has been in progress longer than expected.",
      meta: {
        startedAt: startedAt.toISOString(),
        durationMinutes: row.durationMinutesSnapshot,
      },
    });
    if (created) longRunning += 1;
  }

  const [openCount] = await db.select({
    c: sql<number>`count(*)::int`,
  }).from(servicesSafetyAlertsTable).where(
    inArray(servicesSafetyAlertsTable.status, [
      "open",
      "acknowledged",
      "investigating",
      "escalated",
    ]),
  );

  const openAlerts = openCount?.c ?? 0;
  if (overdue || noShow || longRunning || openAlerts > 0) {
    logger.info({
      overdue,
      noShow,
      longRunning,
      openAlerts,
    }, "Services safety monitor tick");
  }

  return { overdue, noShow, longRunning, openAlerts };
}

export function startServicesSafetyMonitor(): void {
  if (started) return;
  started = true;
  const tick = () => {
    runServicesSafetyMonitorTick().catch((err) => {
      logger.warn({ err }, "Services safety monitor tick failed");
    });
  };
  tick();
  timer = setInterval(tick, INTERVAL_MS);
  if (typeof timer === "object" && timer && "unref" in timer) {
    (timer as NodeJS.Timeout).unref();
  }
  logger.info("Services safety monitor started (60s interval)");
}

export function stopServicesSafetyMonitor(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  started = false;
}

export function isServicesSafetyMonitorStarted(): boolean {
  return started;
}
