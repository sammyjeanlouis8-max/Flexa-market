import { selectedCatalogCountries, serviceBookingFilter, serviceAlertFilter } from "../lib/catalogScope";
/**
 * Flexa Services SAFETY + verification + live monitoring API.
 */
import { Router } from "express";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  db,
  servicesBookingsTable,
  servicesBookingHistoryTable,
  servicesBusinessesTable,
  servicesBookingPinsTable,
  servicesSafetyAlertsTable,
  servicesIncidentsTable,
  servicesTrustedContactsTable,
  servicesLiveLocationSessionsTable,
  servicesSafetyAuditLogsTable,
} from "@workspace/db";
import {
  requireAuth,
  requireNotRestricted,
  hasRole,
  getRole,
} from "../middlewares/auth";
import {
  SERVICES_PUBLIC_LAUNCH,
  canAccessServicesModule,
  canAccessServicesStaff,
  canTransitionServicesBooking,
  normalizeServicesBookingStatus,
} from "../lib/servicesAccess";
import {
  canCustomerConfirmInPerson,
  canProfessionalAccept,
  generateBookingRef,
  verifyPin,
  issueServicesBookingPins,
  notifyCustomerPins,
  SAFETY_ALERT_STATUSES,
} from "../lib/servicesSafety";
import { evaluateCustomerHomeServiceAccess } from "../lib/customerHomeServiceAccess";

const router = Router();

async function requireServicesAuthAccess(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (canAccessServicesModule(req.user)) {
      next();
      return;
    }
    res.status(403).json({ error: "Flexa Services preview is Super Admin only" });
  });
}

/** Admin OR Moderator for live monitoring. */
async function requireAdminOrModerator(
  req: Parameters<typeof requireAuth>[0],
  res: Parameters<typeof requireAuth>[1],
  next: Parameters<typeof requireAuth>[2],
) {
  await requireAuth(req, res, async () => {
    if (hasRole(req.user, "moderator")) {
      next();
      return;
    }
    res.status(403).json({ error: "Admin or Moderator access required" });
  });
}

async function audit(actorId: number | null | undefined, action: string, entityType?: string, entityId?: number, meta?: Record<string, unknown>) {
  await db.insert(servicesSafetyAuditLogsTable).values({
    actorId: actorId ?? null,
    action,
    entityType: entityType ?? null,
    entityId: entityId ?? null,
    meta: meta ?? {},
  });
}

async function loadBookingAccess(userId: number, bookingId: number, user?: { isSuperAdmin?: boolean; role?: string | null } | null) {
  const [booking] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, bookingId)).limit(1);
  if (!booking) return { booking: null, isCustomer: false, isPro: false, business: null as typeof servicesBusinessesTable.$inferSelect | null };
  const [business] = await db.select().from(servicesBusinessesTable)
    .where(eq(servicesBusinessesTable.id, booking.businessId)).limit(1);
  const isCustomer = booking.customerId === userId;
  const isPro = !!(business && (Number(business.ownerId) === Number(userId) || canAccessServicesStaff(user)));
  return { booking, isCustomer, isPro, business: business ?? null };
}

export async function ensureBookingRef(bookingId: number): Promise<string> {
  const [row] = await db.select({
    bookingRef: servicesBookingsTable.bookingRef,
  }).from(servicesBookingsTable).where(eq(servicesBookingsTable.id, bookingId)).limit(1);
  if (row?.bookingRef) return row.bookingRef;
  const ref = generateBookingRef(bookingId);
  await db.update(servicesBookingsTable).set({
    bookingRef: ref,
    updatedAt: new Date(),
  }).where(eq(servicesBookingsTable.id, bookingId));
  return ref;
}

/* ─── Eligibility ────────────────────────────────────────────────────────── */

router.get("/services/safety/eligibility", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const customer = await canCustomerConfirmInPerson(req.userId!);
  const selectedLocation = req.query.serviceLocation != null
    ? String(req.query.serviceLocation)
    : null;
  const homeAccess = await evaluateCustomerHomeServiceAccess({
    userId: req.userId!,
    storedLocation: selectedLocation || "at_customer",
    selectedLocation: selectedLocation || "at_customer",
  });
  const businessId = req.query.businessId != null ? Number(req.query.businessId) : null;
  let professional: Awaited<ReturnType<typeof canProfessionalAccept>> | null = null;
  if (businessId != null && Number.isFinite(businessId)) {
    professional = await canProfessionalAccept(businessId);
  } else {
    // If user owns a business, report first owned business eligibility
    const [owned] = await db.select({ id: servicesBusinessesTable.id })
      .from(servicesBusinessesTable)
      .where(eq(servicesBusinessesTable.ownerId, req.userId!))
      .limit(1);
    if (owned) professional = await canProfessionalAccept(owned.id);
  }

  res.json({
    customer: {
      canConfirmInPerson: customer.ok,
      isPhoneVerified: customer.isPhoneVerified,
      kycStatus: customer.kycStatus,
      reasons: customer.reasons,
      browseWithoutKyc: true,
      homeService: {
        allowed: homeAccess.allowed,
        requiresVerification: homeAccess.requiresVerification,
        identityApproved: homeAccess.identityApproved,
        code: homeAccess.code,
        location: homeAccess.location,
      },
    },
    professional: professional
      ? {
          canAccept: professional.ok,
          identityStatus: professional.identityStatus,
          businessStatus: professional.businessStatus,
          ownerPhoneVerified: professional.ownerPhoneVerified,
          licensesOk: professional.licensesOk,
          requiresLicense: professional.requiresLicense,
          reasons: professional.reasons,
        }
      : null,
    publicLaunch: SERVICES_PUBLIC_LAUNCH,
  });
});

/* ─── Control Center module entry (API metadata) ─────────────────────────── */

router.get("/services/admin/control-center-module", requireAdminOrModerator, async (_req, res) => {
  const [openAlerts] = await db.select({
    c: sql<number>`count(*)::int`,
  }).from(servicesSafetyAlertsTable).where(
    inArray(servicesSafetyAlertsTable.status, ["open", "acknowledged", "investigating", "escalated"]),
  );
  const [liveBookings] = await db.select({
    c: sql<number>`count(*)::int`,
  }).from(servicesBookingsTable).where(
    inArray(servicesBookingsTable.status, ["confirmed", "on_the_way", "arrived", "in_progress"]),
  );

  res.json({
    module: {
      id: "flexa-services-safety",
      title: "Flexa Services Live Safety",
      description: "Live monitoring, dual-PIN verification, incidents & overdue alerts",
      href: "/admin/services/live",
      apiBase: "/api/services/admin/live-monitoring",
      openAlerts: openAlerts?.c ?? 0,
      liveBookings: liveBookings?.c ?? 0,
    },
  });
});

/* ─── PIN verify / recovery ──────────────────────────────────────────────── */

router.post("/services/bookings/:id/verify-start-pin", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const pin = String(req.body?.pin || "").trim();
  if (!/^\d{4,8}$/.test(pin)) {
    res.status(400).json({ error: "PIN must be numeric" }); return;
  }
  const access = await loadBookingAccess(req.userId!, id, req.user);
  if (!access.booking) { res.status(404).json({ error: "Not found" }); return; }
  if (!access.isCustomer && !access.isPro) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const status = normalizeServicesBookingStatus(access.booking.status);
  if (status !== "arrived") {
    res.status(400).json({
      error: "Start PIN only advances arrived → in_progress",
      currentStatus: access.booking.status,
    });
    return;
  }

  const [pinRow] = await db.select().from(servicesBookingPinsTable).where(and(
    eq(servicesBookingPinsTable.bookingId, id),
    eq(servicesBookingPinsTable.pinType, "start"),
    isNull(servicesBookingPinsTable.invalidatedAt),
  )).orderBy(desc(servicesBookingPinsTable.id)).limit(1);

  if (!pinRow) { res.status(404).json({ error: "Start PIN not found" }); return; }
  if (pinRow.usedAt) { res.status(409).json({ error: "Start PIN already used" }); return; }
  if (pinRow.expiresAt.getTime() < Date.now()) {
    res.status(410).json({ error: "Start PIN expired" }); return;
  }
  if (pinRow.attempts >= pinRow.maxAttempts) {
    res.status(429).json({ error: "Too many PIN attempts" }); return;
  }

  const ok = verifyPin(pin, pinRow.pinHash, pinRow.salt);
  if (!ok) {
    await db.update(servicesBookingPinsTable).set({
      attempts: pinRow.attempts + 1,
      updatedAt: new Date(),
    }).where(eq(servicesBookingPinsTable.id, pinRow.id));
    res.status(401).json({
      error: "Invalid PIN",
      attemptsRemaining: Math.max(0, pinRow.maxAttempts - pinRow.attempts - 1),
    });
    return;
  }

  const now = new Date();
  // Atomic consume: PIN use + booking status in one transaction; reject if already used.
  const updated = await db.transaction(async (tx) => {
    const [consumed] = await tx.update(servicesBookingPinsTable).set({
      usedAt: now,
      usedBy: req.userId!,
      updatedAt: now,
    }).where(and(
      eq(servicesBookingPinsTable.id, pinRow.id),
      isNull(servicesBookingPinsTable.usedAt),
      isNull(servicesBookingPinsTable.invalidatedAt),
    )).returning();
    if (!consumed) {
      throw new Error("PIN_ALREADY_USED");
    }
    const [booking] = await tx.update(servicesBookingsTable).set({
      status: "in_progress",
      actualStartAt: now,
      arrivedAt: access.booking.arrivedAt ?? now,
      updatedAt: now,
    }).where(and(
      eq(servicesBookingsTable.id, id),
      eq(servicesBookingsTable.status, access.booking.status),
    )).returning();
    if (!booking) {
      throw new Error("BOOKING_STATUS_RACE");
    }
    await tx.insert(servicesBookingHistoryTable).values({
      bookingId: id,
      fromStatus: access.booking.status,
      toStatus: "in_progress",
      actorId: req.userId!,
      note: "Start PIN verified",
    });
    return booking;
  }).catch((err: any) => {
    const code = String(err?.message || err);
    if (code === "PIN_ALREADY_USED") {
      res.status(409).json({ error: "Start PIN already used" });
      return null;
    }
    if (code === "BOOKING_STATUS_RACE") {
      res.status(409).json({ error: "Booking status changed; retry" });
      return null;
    }
    throw err;
  });
  if (!updated) return;

  await audit(req.userId, "verify_start_pin", "booking", id);

  res.json({
    ok: true,
    booking: {
      id: updated.id,
      status: updated.status,
      actualStartAt: updated.actualStartAt?.toISOString() ?? null,
    },
  });
});

router.post("/services/bookings/:id/verify-end-pin", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const pin = String(req.body?.pin || "").trim();
  if (!/^\d{4,8}$/.test(pin)) {
    res.status(400).json({ error: "PIN must be numeric" }); return;
  }
  const access = await loadBookingAccess(req.userId!, id, req.user);
  if (!access.booking) { res.status(404).json({ error: "Not found" }); return; }
  if (!access.isCustomer && !access.isPro) {
    res.status(403).json({ error: "Forbidden" }); return;
  }

  const status = normalizeServicesBookingStatus(access.booking.status);
  if (status !== "in_progress") {
    res.status(400).json({
      error: "End PIN only completes in_progress → completed",
      currentStatus: access.booking.status,
    });
    return;
  }

  const [pinRow] = await db.select().from(servicesBookingPinsTable).where(and(
    eq(servicesBookingPinsTable.bookingId, id),
    eq(servicesBookingPinsTable.pinType, "end"),
    isNull(servicesBookingPinsTable.invalidatedAt),
  )).orderBy(desc(servicesBookingPinsTable.id)).limit(1);

  if (!pinRow) { res.status(404).json({ error: "End PIN not found" }); return; }
  if (pinRow.usedAt) { res.status(409).json({ error: "End PIN already used" }); return; }
  if (pinRow.expiresAt.getTime() < Date.now()) {
    res.status(410).json({ error: "End PIN expired" }); return;
  }
  if (pinRow.attempts >= pinRow.maxAttempts) {
    res.status(429).json({ error: "Too many PIN attempts" }); return;
  }

  const ok = verifyPin(pin, pinRow.pinHash, pinRow.salt);
  if (!ok) {
    await db.update(servicesBookingPinsTable).set({
      attempts: pinRow.attempts + 1,
      updatedAt: new Date(),
    }).where(eq(servicesBookingPinsTable.id, pinRow.id));
    res.status(401).json({
      error: "Invalid PIN",
      attemptsRemaining: Math.max(0, pinRow.maxAttempts - pinRow.attempts - 1),
    });
    return;
  }

  const now = new Date();
  const updated = await db.transaction(async (tx) => {
    const [consumed] = await tx.update(servicesBookingPinsTable).set({
      usedAt: now,
      usedBy: req.userId!,
      updatedAt: now,
    }).where(and(
      eq(servicesBookingPinsTable.id, pinRow.id),
      isNull(servicesBookingPinsTable.usedAt),
      isNull(servicesBookingPinsTable.invalidatedAt),
    )).returning();
    if (!consumed) throw new Error("PIN_ALREADY_USED");

    const [booking] = await tx.update(servicesBookingsTable).set({
      status: "completed",
      completedAt: now,
      updatedAt: now,
    }).where(and(
      eq(servicesBookingsTable.id, id),
      eq(servicesBookingsTable.status, access.booking.status),
    )).returning();
    if (!booking) throw new Error("BOOKING_STATUS_RACE");

    await tx.update(servicesLiveLocationSessionsTable).set({
      endedAt: now,
      updatedAt: now,
    }).where(and(
      eq(servicesLiveLocationSessionsTable.bookingId, id),
      isNull(servicesLiveLocationSessionsTable.endedAt),
    ));

    await tx.insert(servicesBookingHistoryTable).values({
      bookingId: id,
      fromStatus: access.booking.status,
      toStatus: "completed",
      actorId: req.userId!,
      note: "End PIN verified",
    });
    return booking;
  }).catch((err: any) => {
    const code = String(err?.message || err);
    if (code === "PIN_ALREADY_USED") {
      res.status(409).json({ error: "End PIN already used" });
      return null;
    }
    if (code === "BOOKING_STATUS_RACE") {
      res.status(409).json({ error: "Booking status changed; retry" });
      return null;
    }
    throw err;
  });
  if (!updated) return;

  await audit(req.userId, "verify_end_pin", "booking", id);

  res.json({
    ok: true,
    booking: {
      id: updated.id,
      status: updated.status,
      completedAt: updated.completedAt?.toISOString() ?? null,
    },
  });
});

router.post("/services/bookings/:id/pin-recovery", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const access = await loadBookingAccess(req.userId!, id, req.user);
  if (!access.booking) { res.status(404).json({ error: "Not found" }); return; }
  if (!access.isCustomer) {
    res.status(403).json({ error: "Only the customer can request PIN recovery" }); return;
  }

  await db.update(servicesBookingPinsTable).set({
    recoveryRequestedAt: new Date(),
    updatedAt: new Date(),
  }).where(and(
    eq(servicesBookingPinsTable.bookingId, id),
    isNull(servicesBookingPinsTable.usedAt),
    isNull(servicesBookingPinsTable.invalidatedAt),
  ));

  const [alert] = await db.insert(servicesSafetyAlertsTable).values({
    bookingId: id,
    type: "pin_recovery",
    severity: "medium",
    title: `PIN recovery requested for booking #${id}`,
    body: String(req.body?.reason || "Customer requested PIN recovery").slice(0, 1000),
    status: "open",
    meta: { requestedBy: req.userId },
  }).returning();

  await audit(req.userId, "pin_recovery_requested", "booking", id);
  res.status(201).json({
    ok: true,
    alert: {
      id: alert.id,
      status: alert.status,
      type: alert.type,
    },
    message: "Recovery request submitted. An admin will issue a new PIN to you.",
  });
});

/* ─── Incidents + emergency ──────────────────────────────────────────────── */

router.post("/services/incidents", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const bookingId = body.bookingId != null ? Number(body.bookingId) : null;
  const type = String(body.type || "other").slice(0, 80);
  const severity = String(body.severity || "high").toLowerCase();
  const description = String(body.description || "").slice(0, 4000);
  if (!description) {
    res.status(400).json({ error: "description is required" }); return;
  }

  let reporterRole = String(body.reporterRole || "customer").toLowerCase();
  if (bookingId != null && Number.isFinite(bookingId)) {
    const access = await loadBookingAccess(req.userId!, bookingId, req.user);
    if (!access.booking) { res.status(404).json({ error: "Booking not found" }); return; }
    if (!access.isCustomer && !access.isPro) {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    reporterRole = access.isCustomer ? "customer" : (canAccessServicesStaff(req.user) ? "staff" : "professional");
  } else if (canAccessServicesStaff(req.user)) {
    reporterRole = "staff";
  }

  const [incident] = await db.insert(servicesIncidentsTable).values({
    bookingId: bookingId != null && Number.isFinite(bookingId) ? bookingId : null,
    reporterId: req.userId!,
    reporterRole,
    type,
    severity: ["low", "medium", "high", "critical"].includes(severity) ? severity : "high",
    description,
    status: "open",
  }).returning();

  const [alert] = await db.insert(servicesSafetyAlertsTable).values({
    bookingId: incident.bookingId,
    type: "incident",
    severity: incident.severity,
    title: `Incident reported on booking #${incident.bookingId ?? "n/a"}`,
    body: description.slice(0, 500),
    status: "open",
    meta: { incidentId: incident.id, reporterRole },
  }).returning();

  if (bookingId != null && Number.isFinite(bookingId)) {
    const [booking] = await db.select().from(servicesBookingsTable)
      .where(eq(servicesBookingsTable.id, bookingId)).limit(1);
    if (booking && canTransitionServicesBooking(booking.status, "disputed")) {
      await db.update(servicesBookingsTable).set({
        status: "disputed",
        disputeOpenedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(servicesBookingsTable.id, bookingId));
      await db.insert(servicesBookingHistoryTable).values({
        bookingId,
        fromStatus: booking.status,
        toStatus: "disputed",
        actorId: req.userId!,
        note: `Incident #${incident.id}`,
      });
    }
  }

  await audit(req.userId, "incident_reported", "incident", incident.id, { alertId: alert.id });
  res.status(201).json({
    incident: {
      id: incident.id,
      status: incident.status,
      type: incident.type,
      severity: incident.severity,
      bookingId: incident.bookingId,
    },
    alert: { id: alert.id, status: alert.status },
  });
});

router.post("/services/safety/emergency", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const bookingId = body.bookingId != null ? Number(body.bookingId) : null;
  const details = String(body.details || body.description || "").slice(0, 2000);

  if (bookingId != null && Number.isFinite(bookingId)) {
    const access = await loadBookingAccess(req.userId!, bookingId, req.user);
    if (!access.booking) { res.status(404).json({ error: "Booking not found" }); return; }
    if (!access.isCustomer && !access.isPro) {
      res.status(403).json({ error: "Forbidden" }); return;
    }
  }

  const disclaimer =
    "This is not a substitute for local emergency services. If you are in immediate danger, call your local emergency number.";

  const [alert] = await db.insert(servicesSafetyAlertsTable).values({
    bookingId: bookingId != null && Number.isFinite(bookingId) ? bookingId : null,
    type: "emergency",
    severity: "critical",
    title: "Emergency assistance requested",
    body: details || "User requested emergency assistance via Flexa Services.",
    status: "open",
    meta: {
      requestedBy: req.userId,
      disclaimer,
      lat: body.lat != null ? Number(body.lat) : null,
      lng: body.lng != null ? Number(body.lng) : null,
    },
  }).returning();

  await audit(req.userId, "emergency_requested", "safety_alert", alert.id);

  res.status(201).json({
    ok: true,
    alert: { id: alert.id, status: alert.status, severity: alert.severity },
    message: disclaimer,
    disclaimer,
  });
});

/* ─── Trusted contacts CRUD ──────────────────────────────────────────────── */

router.get("/services/safety/trusted-contacts", requireServicesAuthAccess, async (req, res) => {
  const rows = await db.select().from(servicesTrustedContactsTable)
    .where(eq(servicesTrustedContactsTable.userId, req.userId!))
    .orderBy(asc(servicesTrustedContactsTable.id));
  res.json({
    contacts: rows.map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      email: r.email,
      relationship: r.relationship,
      createdAt: r.createdAt.toISOString(),
    })),
  });
});

router.post("/services/safety/trusted-contacts", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const name = String(body.name || "").trim().slice(0, 120);
  if (!name) { res.status(400).json({ error: "name is required" }); return; }
  const [row] = await db.insert(servicesTrustedContactsTable).values({
    userId: req.userId!,
    name,
    phone: body.phone != null ? String(body.phone).slice(0, 40) : null,
    email: body.email != null ? String(body.email).slice(0, 160) : null,
    relationship: String(body.relationship || "").slice(0, 80),
  }).returning();
  await audit(req.userId, "trusted_contact_created", "trusted_contact", row.id);
  res.status(201).json({
    contact: {
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email,
      relationship: row.relationship,
    },
  });
});

router.patch("/services/safety/trusted-contacts/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [existing] = await db.select().from(servicesTrustedContactsTable).where(and(
    eq(servicesTrustedContactsTable.id, id),
    eq(servicesTrustedContactsTable.userId, req.userId!),
  )).limit(1);
  if (!existing) { res.status(404).json({ error: "Not found" }); return; }
  const body = req.body ?? {};
  const patch: Partial<typeof servicesTrustedContactsTable.$inferInsert> = { updatedAt: new Date() };
  if (body.name != null) patch.name = String(body.name).trim().slice(0, 120);
  if (body.phone != null) patch.phone = String(body.phone).slice(0, 40);
  if (body.email != null) patch.email = String(body.email).slice(0, 160);
  if (body.relationship != null) patch.relationship = String(body.relationship).slice(0, 80);
  const [row] = await db.update(servicesTrustedContactsTable).set(patch)
    .where(eq(servicesTrustedContactsTable.id, id)).returning();
  res.json({
    contact: {
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email,
      relationship: row.relationship,
    },
  });
});

router.delete("/services/safety/trusted-contacts/:id", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const deleted = await db.delete(servicesTrustedContactsTable).where(and(
    eq(servicesTrustedContactsTable.id, id),
    eq(servicesTrustedContactsTable.userId, req.userId!),
  )).returning({ id: servicesTrustedContactsTable.id });
  if (!deleted.length) { res.status(404).json({ error: "Not found" }); return; }
  await audit(req.userId, "trusted_contact_deleted", "trusted_contact", id);
  res.json({ ok: true });
});

/* ─── Live location consent sessions ─────────────────────────────────────── */

router.post("/services/bookings/:id/live-location", requireServicesAuthAccess, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const access = await loadBookingAccess(req.userId!, id, req.user);
  if (!access.booking) { res.status(404).json({ error: "Not found" }); return; }
  if (!access.isCustomer && !access.isPro) {
    res.status(403).json({ error: "Forbidden" }); return;
  }
  const status = normalizeServicesBookingStatus(access.booking.status);
  if (!["arrived", "in_progress", "on_the_way"].includes(status)) {
    res.status(400).json({ error: "Live location is only available during an active service" }); return;
  }

  const now = new Date();
  const lat = req.body?.lat != null ? Number(req.body.lat) : null;
  const lng = req.body?.lng != null ? Number(req.body.lng) : null;

  const [existing] = await db.select().from(servicesLiveLocationSessionsTable).where(and(
    eq(servicesLiveLocationSessionsTable.bookingId, id),
    eq(servicesLiveLocationSessionsTable.userId, req.userId!),
    isNull(servicesLiveLocationSessionsTable.endedAt),
  )).limit(1);

  if (existing) {
    const [updated] = await db.update(servicesLiveLocationSessionsTable).set({
      lastLat: lat ?? existing.lastLat,
      lastLng: lng ?? existing.lastLng,
      updatedAt: now,
    }).where(eq(servicesLiveLocationSessionsTable.id, existing.id)).returning();
    res.json({
      session: {
        id: updated.id,
        bookingId: updated.bookingId,
        startedAt: updated.startedAt.toISOString(),
        lastLat: updated.lastLat,
        lastLng: updated.lastLng,
      },
    });
    return;
  }

  const [session] = await db.insert(servicesLiveLocationSessionsTable).values({
    bookingId: id,
    userId: req.userId!,
    consentAt: now,
    startedAt: now,
    lastLat: lat,
    lastLng: lng,
  }).returning();
  await audit(req.userId, "live_location_started", "booking", id);
  res.status(201).json({
    session: {
      id: session.id,
      bookingId: session.bookingId,
      startedAt: session.startedAt.toISOString(),
      lastLat: session.lastLat,
      lastLng: session.lastLng,
    },
  });
});

router.delete("/services/bookings/:id/live-location", requireServicesAuthAccess, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const now = new Date();
  const updated = await db.update(servicesLiveLocationSessionsTable).set({
    endedAt: now,
    updatedAt: now,
  }).where(and(
    eq(servicesLiveLocationSessionsTable.bookingId, id),
    eq(servicesLiveLocationSessionsTable.userId, req.userId!),
    isNull(servicesLiveLocationSessionsTable.endedAt),
  )).returning({ id: servicesLiveLocationSessionsTable.id });
  await audit(req.userId, "live_location_ended", "booking", id);
  res.json({ ok: true, ended: updated.length });
});

/* ─── Admin live monitoring ──────────────────────────────────────────────── */

router.get("/services/admin/live-monitoring", requireAdminOrModerator, async (req, res): Promise<void> => {
  const countries = selectedCatalogCountries(req.user!, req.query.country);
  const bookingScope = serviceBookingFilter(countries);
  const alertScope = serviceAlertFilter(countries);
  const statusFilter = req.query.status ? String(req.query.status).split(",").map((s) => s.trim()).filter(Boolean) : null;
  const alertStatus = req.query.alertStatus ? String(req.query.alertStatus) : null;
  const q = req.query.q ? String(req.query.q).trim() : "";

  const liveStatuses = statusFilter?.length
    ? statusFilter
    : ["confirmed", "on_the_way", "arrived", "in_progress", "disputed"];

  const bookings = await db.select({
    id: servicesBookingsTable.id,
    bookingRef: servicesBookingsTable.bookingRef,
    status: servicesBookingsTable.status,
    serviceLocation: servicesBookingsTable.serviceLocation,
    startsAt: servicesBookingsTable.startsAt,
    endsAt: servicesBookingsTable.endsAt,
    expectedEndAt: servicesBookingsTable.expectedEndAt,
    actualStartAt: servicesBookingsTable.actualStartAt,
    arrivedAt: servicesBookingsTable.arrivedAt,
    onTheWayAt: servicesBookingsTable.onTheWayAt,
    businessId: servicesBookingsTable.businessId,
    customerId: servicesBookingsTable.customerId,
    serviceNameSnapshot: servicesBookingsTable.serviceNameSnapshot,
  }).from(servicesBookingsTable)
    .where(and(bookingScope, inArray(servicesBookingsTable.status, liveStatuses)))
    .orderBy(desc(servicesBookingsTable.startsAt))
    .limit(200);

  const filtered = q
    ? bookings.filter((b) =>
      String(b.id).includes(q)
      || String(b.bookingRef || "").toLowerCase().includes(q.toLowerCase())
      || String(b.serviceNameSnapshot || "").toLowerCase().includes(q.toLowerCase()))
    : bookings;

  const [counts] = await db.select({
    confirmed: sql<number>`count(*) FILTER (WHERE status = 'confirmed')::int`,
    onTheWay: sql<number>`count(*) FILTER (WHERE status = 'on_the_way')::int`,
    arrived: sql<number>`count(*) FILTER (WHERE status IN ('arrived','checked_in'))::int`,
    inProgress: sql<number>`count(*) FILTER (WHERE status = 'in_progress')::int`,
    disputed: sql<number>`count(*) FILTER (WHERE status = 'disputed')::int`,
  }).from(servicesBookingsTable).where(bookingScope);

  let openAlertsQuery = db.select({
    c: sql<number>`count(*)::int`,
  }).from(servicesSafetyAlertsTable).where(
    and(alertScope, inArray(servicesSafetyAlertsTable.status, ["open", "acknowledged", "investigating", "escalated"])),
  );
  const [openAlerts] = await openAlertsQuery;

  const alerts = await db.select().from(servicesSafetyAlertsTable)
    .where(
      and(alertScope, alertStatus
        ? eq(servicesSafetyAlertsTable.status, alertStatus)
        : inArray(servicesSafetyAlertsTable.status, ["open", "acknowledged", "investigating", "escalated"])),
    )
    .orderBy(desc(servicesSafetyAlertsTable.createdAt))
    .limit(100);

  const { withCustomerPreviews } = await import("../lib/adminPreviews");
  const withCustomers = await withCustomerPreviews(filtered);
  res.json({
    counts: {
      confirmed: counts?.confirmed ?? 0,
      onTheWay: counts?.onTheWay ?? 0,
      arrived: counts?.arrived ?? 0,
      inProgress: counts?.inProgress ?? 0,
      disputed: counts?.disputed ?? 0,
      openAlerts: openAlerts?.c ?? 0,
    },
    bookings: withCustomers.map((b) => ({
      id: b.id,
      customerName: b.customerName,
      customerAvatar: b.customerAvatar,
      bookingRef: b.bookingRef,
      status: b.status,
      serviceLocation: b.serviceLocation,
      serviceName: b.serviceNameSnapshot,
      startsAt: b.startsAt.toISOString(),
      endsAt: b.endsAt.toISOString(),
      expectedEndAt: b.expectedEndAt?.toISOString() ?? null,
      actualStartAt: b.actualStartAt?.toISOString() ?? null,
      arrivedAt: b.arrivedAt?.toISOString() ?? null,
      onTheWayAt: b.onTheWayAt?.toISOString() ?? null,
      businessId: b.businessId,
      customerId: b.customerId,
    })),
    alerts: alerts.map((a) => ({
      id: a.id,
      bookingId: a.bookingId,
      type: a.type,
      severity: a.severity,
      title: a.title,
      status: a.status,
      createdAt: a.createdAt.toISOString(),
    })),
    module: {
      id: "flexa-services-safety",
      title: "Flexa Services Live Safety",
      href: "/admin/services/live",
    },
  });
});

router.get("/services/admin/live-monitoring/:bookingId", requireAdminOrModerator, async (req, res): Promise<void> => {
  const bookingId = Number(req.params.bookingId);
  const [booking] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, bookingId)).limit(1);
  if (!booking) { res.status(404).json({ error: "Not found" }); return; }

  const history = await db.select().from(servicesBookingHistoryTable)
    .where(eq(servicesBookingHistoryTable.bookingId, bookingId))
    .orderBy(asc(servicesBookingHistoryTable.createdAt));

  const alerts = await db.select().from(servicesSafetyAlertsTable)
    .where(eq(servicesSafetyAlertsTable.bookingId, bookingId))
    .orderBy(desc(servicesSafetyAlertsTable.createdAt));

  const incidents = await db.select().from(servicesIncidentsTable)
    .where(eq(servicesIncidentsTable.bookingId, bookingId))
    .orderBy(desc(servicesIncidentsTable.createdAt));

  const pins = await db.select({
    id: servicesBookingPinsTable.id,
    pinType: servicesBookingPinsTable.pinType,
    attempts: servicesBookingPinsTable.attempts,
    maxAttempts: servicesBookingPinsTable.maxAttempts,
    expiresAt: servicesBookingPinsTable.expiresAt,
    usedAt: servicesBookingPinsTable.usedAt,
    invalidatedAt: servicesBookingPinsTable.invalidatedAt,
    recoveryRequestedAt: servicesBookingPinsTable.recoveryRequestedAt,
    createdAt: servicesBookingPinsTable.createdAt,
  }).from(servicesBookingPinsTable)
    .where(eq(servicesBookingPinsTable.bookingId, bookingId))
    .orderBy(desc(servicesBookingPinsTable.createdAt));

  const locations = await db.select().from(servicesLiveLocationSessionsTable)
    .where(eq(servicesLiveLocationSessionsTable.bookingId, bookingId))
    .orderBy(desc(servicesLiveLocationSessionsTable.startedAt));

  const [business] = await db.select({
    id: servicesBusinessesTable.id,
    name: servicesBusinessesTable.name,
    ownerId: servicesBusinessesTable.ownerId,
    identityStatus: servicesBusinessesTable.identityStatus,
    status: servicesBusinessesTable.status,
  }).from(servicesBusinessesTable).where(eq(servicesBusinessesTable.id, booking.businessId)).limit(1);

  res.json({
    booking: {
      id: booking.id,
      bookingRef: booking.bookingRef,
      status: booking.status,
      serviceLocation: booking.serviceLocation,
      startsAt: booking.startsAt.toISOString(),
      endsAt: booking.endsAt.toISOString(),
      expectedEndAt: booking.expectedEndAt?.toISOString() ?? null,
      actualStartAt: booking.actualStartAt?.toISOString() ?? null,
      arrivedAt: booking.arrivedAt?.toISOString() ?? null,
      onTheWayAt: booking.onTheWayAt?.toISOString() ?? null,
      disputeOpenedAt: booking.disputeOpenedAt?.toISOString() ?? null,
      customerKycRequired: booking.customerKycRequired,
      customerVerifiedAtBooking: booking.customerVerifiedAtBooking?.toISOString() ?? null,
      professionalVerifiedAtBooking: booking.professionalVerifiedAtBooking?.toISOString() ?? null,
      customerId: booking.customerId,
      businessId: booking.businessId,
      serviceName: booking.serviceNameSnapshot,
    },
    business,
    history: history.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      actorId: h.actorId,
      note: h.note,
      createdAt: h.createdAt.toISOString(),
    })),
    alerts: alerts.map((a) => ({
      id: a.id,
      type: a.type,
      severity: a.severity,
      title: a.title,
      body: a.body,
      status: a.status,
      createdAt: a.createdAt.toISOString(),
    })),
    incidents: incidents.map((i) => ({
      id: i.id,
      type: i.type,
      severity: i.severity,
      description: i.description,
      status: i.status,
      reporterRole: i.reporterRole,
      createdAt: i.createdAt.toISOString(),
    })),
    pins: pins.map((p) => ({
      id: p.id,
      pinType: p.pinType,
      attempts: p.attempts,
      maxAttempts: p.maxAttempts,
      expiresAt: p.expiresAt.toISOString(),
      usedAt: p.usedAt?.toISOString() ?? null,
      invalidatedAt: p.invalidatedAt?.toISOString() ?? null,
      recoveryRequestedAt: p.recoveryRequestedAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
      // Never return clear PIN / hash / salt to staff
    })),
    liveLocation: locations.map((l) => ({
      id: l.id,
      userId: l.userId,
      startedAt: l.startedAt.toISOString(),
      endedAt: l.endedAt?.toISOString() ?? null,
      lastLat: l.lastLat,
      lastLng: l.lastLng,
    })),
  });
});

router.patch("/services/admin/safety-alerts/:id", requireAdminOrModerator, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const [alert] = await db.select().from(servicesSafetyAlertsTable)
    .where(eq(servicesSafetyAlertsTable.id, id)).limit(1);
  if (!alert) { res.status(404).json({ error: "Not found" }); return; }

  const toStatus = String(req.body?.status || "").trim().toLowerCase();
  if (!SAFETY_ALERT_STATUSES.includes(toStatus as typeof SAFETY_ALERT_STATUSES[number])) {
    res.status(400).json({ error: `status must be one of: ${SAFETY_ALERT_STATUSES.join(", ")}` }); return;
  }

  const now = new Date();
  const patch: Partial<typeof servicesSafetyAlertsTable.$inferInsert> = {
    status: toStatus,
    updatedAt: now,
  };
  if (toStatus === "acknowledged") {
    patch.acknowledgedBy = req.userId!;
    patch.acknowledgedAt = now;
  }
  if (toStatus === "resolved") {
    patch.resolvedBy = req.userId!;
    patch.resolvedAt = now;
  }
  if (req.body?.assignedTo != null) {
    patch.assignedTo = Number(req.body.assignedTo);
  }

  const [updated] = await db.update(servicesSafetyAlertsTable).set(patch)
    .where(eq(servicesSafetyAlertsTable.id, id)).returning();
  await audit(req.userId, `alert_${toStatus}`, "safety_alert", id);
  res.json({
    alert: {
      id: updated.id,
      status: updated.status,
      severity: updated.severity,
      type: updated.type,
      acknowledgedAt: updated.acknowledgedAt?.toISOString() ?? null,
      resolvedAt: updated.resolvedAt?.toISOString() ?? null,
    },
  });
});

router.post("/services/admin/bookings/:id/pin-recovery-issue", requireAuth, async (req, res): Promise<void> => {
  // SuperAdmin or Admin only (not moderator)
  const role = getRole(req.user);
  if (role !== "admin" && role !== "superadmin" && !req.user?.isSuperAdmin) {
    res.status(403).json({ error: "Admin access required" }); return;
  }
  if (!req.user?.isSuperAdmin && role === "admin" && (req.user as any)?.isAdminSuspended) {
    res.status(403).json({ error: "Admin account suspended" }); return;
  }

  const id = Number(req.params.id);
  const [booking] = await db.select().from(servicesBookingsTable)
    .where(eq(servicesBookingsTable.id, id)).limit(1);
  if (!booking) { res.status(404).json({ error: "Not found" }); return; }

  const pins = await issueServicesBookingPins(id, req.userId);
  // Persist clear PINs temporarily for the customer's one-shot notification read.
  // Admin/live monitoring never receives clear digits; customer my-notifications redacts after delivery.
  await notifyCustomerPins({
    customerId: booking.customerId,
    businessId: booking.businessId,
    bookingId: id,
    startPin: pins.startPin,
    endPin: pins.endPin,
    expiresAt: pins.expiresAt,
    persistClearPins: true,
  });

  // Resolve open pin_recovery alerts for this booking
  await db.update(servicesSafetyAlertsTable).set({
    status: "resolved",
    resolvedBy: req.userId!,
    resolvedAt: new Date(),
    updatedAt: new Date(),
  }).where(and(
    eq(servicesSafetyAlertsTable.bookingId, id),
    eq(servicesSafetyAlertsTable.type, "pin_recovery"),
    inArray(servicesSafetyAlertsTable.status, ["open", "acknowledged", "investigating", "escalated"]),
  ));

  await audit(req.userId, "pin_recovery_issued", "booking", id);
  res.json({
    ok: true,
    message: "New PINs issued to customer via notification",
    expiresAt: pins.expiresAt.toISOString(),
    // Clear PINs are NOT returned to admin — only delivered to customer
  });
});

export { ensureBookingRef as ensureServicesBookingRef };
export default router;
