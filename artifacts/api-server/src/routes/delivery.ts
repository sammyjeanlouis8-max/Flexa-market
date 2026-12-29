import {dueForCountry} from "../lib/handoffPolicy";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import { satellitePreview } from "../lib/driverSatellite";
import { Router } from "express";
import { db, autopartsOrdersTable, driverApplicationsTable, driversTable, deliveriesTable, usersTable, notificationsTable, promoWalletTable, walletTransactionsTable, transactionsTable, listingsTable, conversationsTable } from "@workspace/db";
import { eq, and, desc, or, sql, inArray, isNull, isNotNull, notInArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { releaseEscrow } from "./transactions";
import { emitDriverLocation, emitAdminDriverUpdate, emitDeliveryStatus } from "../lib/socketServer";
import { safeNotify } from "../lib/safeNotify";

import { requireAuth, requireAdmin, requireSuperAdmin } from "../middlewares/auth";
import { operationalScopeWhere, operationalTargetAllowed } from "../lib/adminOperationalScope";
import { enqueueForceReviewAlerts, flushForceReviewEvents, withForceReviewInfo } from "../lib/deliveryForceReview";
import { logAdminAction } from "../lib/auditLogger";
import { sendSms } from "../lib/twilio";
import { sendPushToUser } from "../lib/push";
import { sendExpoPushToUser } from "../lib/expo-push";
import { calculateDeliveryPrice, getAvailableCities, haversineKm, lookupCity, getOsrmDistanceKm, DRIVER_COMMISSION_PCT } from "../lib/deliveryPricing";
import { getExchangeRate } from "../lib/exchange-rate";
import { sendEmail } from "../lib/email";
import {
  deliveryCreatedEmail,
  deliveryStatusEmail,
  deliveryCompletedEmail,
} from "../lib/emailTemplates";
import {
  getCommuneMatchTokens,
  getCommuneMatchTokensForDepartment,
  haitiZonesApiPayload,
  HAITI_COMMUNES_BY_DEPARTMENT,
  parseWorkZonesJson,
  validateWorkZones,
} from "../lib/haitiGeography";
import { notifyBuyerHaitiDeliveryPin } from "../lib/haitiDeliveryPinNotify";
import { isDomesticHaitiPinDelivery } from "../lib/deliveryConfirmationPolicy";
import {
  findMissingDriverDocs,
  isUncertainDriverPhotoAssignment,
} from "../lib/haitiDriverDocs";
import {
  driverDocUpload,
  uploadDriverDocument,
  serveDriverDocument,
  documentBelongsToApplicant,
} from "../lib/driverDocAccess";
import {
  evaluatePinGate,
  freshPinSecurityFields,
  freshReturnCodeSecurityFields,
  genDeliveryCode,
  generateTrackingNumber,
  nextFailedPinState,
  resolvePinMaxAttempts,
} from "../lib/deliverySecurity";
import {
  consumePublicTrackRateLimit,
  normalizeTrackingNumber,
  toPublicTrackingShipment,
  validPublicTrackingNumber,
} from "../lib/publicTrackAdapter";

/** @deprecated Prefer haitiZonesApiPayload / HAITI_COMMUNES_BY_DEPARTMENT */
export const HAITI_DEPARTMENT_CITIES = HAITI_COMMUNES_BY_DEPARTMENT;

function getCommunesForDepartment(department: string): string[] {
  return getCommuneMatchTokensForDepartment(department);
}

/** Build pickup-city filter from driver department + optional multi-commune work zones. */
function buildDriverZoneFilter(driver: {
  department?: string | null;
  commune?: string | null;
  workZones?: string | null;
}): ReturnType<typeof sql> | undefined {
  const selected = parseWorkZonesJson(driver.workZones);
  if (selected.length > 0) {
    const tokens = getCommuneMatchTokens(selected);
    if (tokens.length > 0) {
      return sql`LOWER(${deliveriesTable.pickupCity}) = ANY(ARRAY[${sql.join(tokens.map((c) => sql`${c}::text`), sql`, `)}])`;
    }
  }
  const depCommunes = driver.department ? getCommunesForDepartment(driver.department) : [];
  if (depCommunes.length > 0) {
    return sql`LOWER(${deliveriesTable.pickupCity}) = ANY(ARRAY[${sql.join(depCommunes.map((c) => sql`${c}::text`), sql`, `)}])`;
  }
  if (driver.commune) {
    return sql`LOWER(${deliveriesTable.pickupCity}) = LOWER(${driver.commune})`;
  }
  return undefined;
}

/** @deprecated Use genDeliveryCode from deliverySecurity — kept as alias for call sites. */
function genCode(): string {
  return genDeliveryCode();
}

const router = Router();

// Best-effort dual-channel push (web + mobile). Never throws — push is a
// nice-to-have on top of the durable DB notification + SMS already sent.
// IMPORTANT: never include the secret verification code in a push payload.
async function pushBoth(
  userId: number | null | undefined,
  title: string,
  body: string,
  data?: Record<string, unknown>,
): Promise<void> {
  if (!userId) return;
  const payload: any = { title, body, ...(data ? { data } : {}) };
  await Promise.all([
    sendPushToUser(userId, payload).catch(() => {}),
    sendExpoPushToUser(userId, payload).catch(() => {}),
  ]);
}

const DELIVERY_COUNTRIES = ["Haiti"];
const DRIVER_PICKUP_TIMEOUT_MINUTES = 60;

/**
 * Returns abandoned pre-pickup assignments to the public delivery pool.
 *
 * The guarded UPDATE is the concurrency boundary: if a driver advances the
 * delivery at the same moment this job runs, PostgreSQL re-checks the status
 * predicate after taking the row lock. A delivery that is no longer
 * "driver_assigned" cannot be reset.
 */
export async function runStaleDriverAssignmentJob(): Promise<number> {
  const staleAssignments = await db.transaction(async (dbtx) => {
    const stale = await dbtx
      .select({
        id: deliveriesTable.id,
        buyerId: deliveriesTable.buyerId,
        sellerId: deliveriesTable.sellerId,
        abandonedDriverUserId: deliveriesTable.driverUserId,
      })
      .from(deliveriesTable)
      .where(and(
        eq(deliveriesTable.status, "driver_assigned"),
        sql`${deliveriesTable.acceptedAt} <= NOW() - (${DRIVER_PICKUP_TIMEOUT_MINUTES} * INTERVAL '1 minute')`,
      ))
      .for("update", { skipLocked: true });

    if (stale.length === 0) return stale;

    await dbtx
      .update(deliveriesTable)
      .set({
        status: "waiting",
        driverId: null,
        driverUserId: null,
        verificationCode: null,
        acceptedAt: null,
        updatedAt: new Date(),
      } as any)
      .where(and(
        inArray(deliveriesTable.id, stale.map((delivery) => delivery.id)),
        eq(deliveriesTable.status, "driver_assigned"),
      ));

    return stale;
  });

  for (const delivery of staleAssignments) {
    const buyerMessage = "Chofè a pa t kòmanse ranmase kòmand lan nan 60 minit. Livrezon an retounen nan lis la pou yon lòt chofè pran li. Ou p ap peye anyen anplis.";
    const sellerMessage = "Chofè ki te aksepte livrezon an pa t rive nan 60 minit. Sistèm nan ap chèche yon lòt chofè otomatikman.";
    const driverMessage = "Livrezon sa a retire sou kont ou paske pa t gen pwogrè pickup pandan 60 minit. Li retounen nan lis livrezon disponib yo.";

    const systemActorId =
      delivery.abandonedDriverUserId
      || delivery.sellerId
      || delivery.buyerId;
    await Promise.all([
      safeNotify({
        referenceId: delivery.id,
        actorId: systemActorId,
        userId: delivery.buyerId,
        type: "driver_timeout",
        isRead: false,
        message: buyerMessage,
      }),
      safeNotify({
        referenceId: delivery.id,
        actorId: systemActorId,
        userId: delivery.sellerId,
        type: "driver_timeout",
        isRead: false,
        message: sellerMessage,
      }),
      delivery.abandonedDriverUserId
        ? safeNotify({
            referenceId: delivery.id,
            actorId: systemActorId,
            userId: delivery.abandonedDriverUserId,
            type: "driver_timeout",
            isRead: false,
            message: driverMessage,
          })
        : Promise.resolve(),
      delivery.abandonedDriverUserId
        ? db.update(driversTable)
            .set({ flaggedForReview: true })
            .where(eq(driversTable.userId, delivery.abandonedDriverUserId))
            .catch(() => {})
        : Promise.resolve(),
      pushBoth(delivery.buyerId, "N ap chèche yon lòt chofè", buyerMessage, {
        deliveryId: delivery.id,
        type: "driver_timeout",
      }),
      pushBoth(delivery.sellerId, "Chofè a depase delè pickup la", sellerMessage, {
        deliveryId: delivery.id,
        type: "driver_timeout",
      }),
      delivery.abandonedDriverUserId
        ? pushBoth(delivery.abandonedDriverUserId, "Delè pickup la ekspire", driverMessage, {
            deliveryId: delivery.id,
            type: "driver_timeout",
          })
        : Promise.resolve(),
    ]);

    emitDeliveryStatus(delivery.id, { status: "waiting" });
    emitAdminDriverUpdate({
      deliveryId: delivery.id,
      driverUserId: delivery.abandonedDriverUserId,
      type: "driver_timeout",
    });
  }

  return staleAssignments.length;
}

// ── Admin scope helpers (mirrors admin.ts pattern) ─────────────────────────
function parseAdminCountries(admin: any): string[] {
  if (!admin?.adminScopeCountries) return [];
  try { return JSON.parse(admin.adminScopeCountries) as string[]; } catch { return []; }
}

/** Returns WHERE conditions scoping to this admin's allowed countries/cities */
function driverAppScopeConditions(admin: any) {
  if (admin?.isSuperAdmin) return [];
  const conds: any[] = [];
  const countries = parseAdminCountries(admin);
  if (countries.length > 1) {
    conds.push(inArray(driverApplicationsTable.country, countries));
  } else if (countries.length === 1) {
    conds.push(eq(driverApplicationsTable.country, countries[0]));
  } else if (admin?.adminScopeCountry) {
    conds.push(eq(driverApplicationsTable.country, admin.adminScopeCountry));
  }
  return conds;
}

/** Returns error string if admin is not allowed to act on this app, or null if OK */
function assertDriverAppInScope(admin: any, appCountry: string | null): string | null {
  if (admin?.isSuperAdmin) return null;
  if (!appCountry) return null;
  const countries = parseAdminCountries(admin);
  if (countries.length > 0) {
    if (!countries.includes(appCountry)) {
      return `Aksè refize: chofe sa a nan "${appCountry}" — pa nan zòn ou (${countries.join(", ")})`;
    }
    return null;
  }
  if (admin?.adminScopeCountry && admin.adminScopeCountry !== appCountry) {
    return `Aksè refize: chofe sa a nan "${appCountry}" — pa nan zòn ou (${admin.adminScopeCountry})`;
  }
  return null;
}

// ── Driver Applications ────────────────────────────────────────────────────────

// GET /api/delivery/application — get my application status (legacy path)
router.get("/delivery/application", requireAuth, async (req, res): Promise<void> => {
  const [app] = await db
    .select()
    .from(driverApplicationsTable)
    .where(eq(driverApplicationsTable.userId, req.userId!))
    .orderBy(desc(driverApplicationsTable.createdAt))
    .limit(1);

  const [driver] = await db
    .select()
    .from(driversTable)
    .where(eq(driversTable.userId, req.userId!))
    .limit(1);

  res.json({ application: app ?? null, driver: driver ?? null });
});

// GET /api/driver/my-application — get the driver's latest application with full status details
router.get("/driver/my-application", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  const [app] = await db
    .select({
      id: driverApplicationsTable.id,
      status: driverApplicationsTable.status,
      firstName: driverApplicationsTable.firstName,
      lastName: driverApplicationsTable.lastName,
      city: driverApplicationsTable.city,
      country: driverApplicationsTable.country,
      vehicleType: driverApplicationsTable.vehicleType,
      adminNote: driverApplicationsTable.adminNote,
      submittedAt: driverApplicationsTable.createdAt,
      reviewedAt: driverApplicationsTable.reviewedAt,
      updatedAt: driverApplicationsTable.updatedAt,
    })
    .from(driverApplicationsTable)
    .where(eq(driverApplicationsTable.userId, userId))
    .orderBy(desc(driverApplicationsTable.createdAt))
    .limit(1);

  const [driver] = await db
    .select({
      id: driversTable.id,
      status: driversTable.status,
      rating: driversTable.rating,
      deliveryCount: driversTable.deliveryCount,
      earningsTotal: driversTable.earningsTotal,
    })
    .from(driversTable)
    .where(eq(driversTable.userId, userId))
    .limit(1);

  res.json({
    application: app
      ? {
          id: app.id,
          status: app.status,
          firstName: app.firstName,
          lastName: app.lastName,
          city: app.city ?? null,
          country: app.country ?? null,
          vehicleType: app.vehicleType ?? null,
          adminNote: app.adminNote ?? null,
          rejectionReason: app.adminNote ?? null,
          submittedAt: app.submittedAt,
          reviewedAt: app.reviewedAt ?? null,
          updatedAt: app.updatedAt,
        }
      : null,
    driver: driver
      ? {
          id: driver.id,
          status: driver.status,
          rating: driver.rating,
          deliveryCount: driver.deliveryCount,
          earningsTotal: driver.earningsTotal,
        }
      : null,
  });
});

function buildApplicationValues(userId: number, country: string, body: any, status: string) {
  const {
    firstName, lastName, dateOfBirth, address, city,
    whatsappNumber, callPhone, email,
    hasSmartphone, hasStableInternet, hasFastPhone,
    phoneBrand, phoneModel, phoneOs, internetProvider,
    vehicleType, vehicleBrand, vehicleModel, vehicleYear, vehicleColor,
    licensePlateNumber, licenseNumber, licenseExpiry,
    photoFront, photoSide, photoBody, photoIdSelfie, photoNationalId,
    photoVehicleRegistration, photoVehicleInsurance,
    photoLicenseFront, photoLicenseBack,
    photoVehicleFront, photoVehicleSide, photoLicensePlate, photoVehicleBack,
    facePhotoFront, facePhotoLeft, facePhotoRight, facePhotoHoldingId,
    insuranceNumber, selfiePhotoUrl,
    bankName, bankAccountName, bankAccountNumber, preferredPaymentMethod,
    workZones, workHours, maxDeliveryKm, residentialDepartment,
    docsNeedReview,
  } = body;

  const phone = String(callPhone || whatsappNumber || "").trim().slice(0, 30);
  const nameParts = String(firstName || "").trim().split(/\s+/);
  const resolvedFirst = String(firstName || "").trim().slice(0, 80) || "Applicant";
  const resolvedLast = String(lastName || "").trim().slice(0, 80)
    || (nameParts.length > 1 ? nameParts.slice(1).join(" ").slice(0, 80) : "Driver");

  const nationalId = photoNationalId ? String(photoNationalId) : null;
  const holdingId = facePhotoHoldingId ? String(facePhotoHoldingId) : null;
  // Never dual-write the national ID into selfie slots.
  let idSelfie = photoIdSelfie ? String(photoIdSelfie) : null;
  if (nationalId && idSelfie && idSelfie === nationalId) idSelfie = null;
  if (holdingId && idSelfie && idSelfie === holdingId && nationalId) idSelfie = null;

  const values: Record<string, unknown> = {
    userId,
    status,
    firstName: resolvedFirst,
    lastName: resolvedLast,
    dateOfBirth: String(dateOfBirth || "").trim() || "1900-01-01",
    address: String(address || city || "").trim().slice(0, 200) || "—",
    city: String(city || residentialDepartment || "").trim().slice(0, 100) || "—",
    country,
    whatsappNumber: String(whatsappNumber || phone).trim().slice(0, 30) || phone || "—",
    callPhone: phone || "—",
    hasSmartphone: hasSmartphone != null ? Boolean(hasSmartphone) : true,
    hasStableInternet: hasStableInternet != null ? Boolean(hasStableInternet) : true,
    hasFastPhone: hasFastPhone != null ? Boolean(hasFastPhone) : true,
    phoneBrand: phoneBrand ? String(phoneBrand).trim().slice(0, 60) : null,
    phoneModel: phoneModel ? String(phoneModel).trim().slice(0, 60) : null,
    phoneOs: phoneOs ? String(phoneOs).trim() : null,
    internetProvider: internetProvider ? String(internetProvider).trim().slice(0, 80) : (email ? String(email).trim().slice(0, 80) : null),
    vehicleType: vehicleType ? String(vehicleType) : null,
    vehicleBrand: vehicleBrand ? String(vehicleBrand).trim().slice(0, 80) : null,
    vehicleModel: vehicleModel ? String(vehicleModel).trim().slice(0, 80) : null,
    vehicleYear: vehicleYear ? String(vehicleYear).trim() : null,
    vehicleColor: vehicleColor ? String(vehicleColor).trim().slice(0, 40) : null,
    licensePlateNumber: licensePlateNumber ? String(licensePlateNumber).trim().toUpperCase().slice(0, 20) : null,
    licenseNumber: licenseNumber ? String(licenseNumber).trim().slice(0, 60) : null,
    licenseExpiry: licenseExpiry ? String(licenseExpiry).trim() : null,
    photoFront: (photoFront ?? photoVehicleFront) ? String(photoFront ?? photoVehicleFront) : null,
    photoSide: (photoSide ?? photoVehicleSide) ? String(photoSide ?? photoVehicleSide) : null,
    photoBody: photoBody ? String(photoBody) : null,
    photoIdSelfie: idSelfie,
    photoNationalId: nationalId,
    photoVehicleRegistration: photoVehicleRegistration ? String(photoVehicleRegistration) : null,
    photoVehicleInsurance: photoVehicleInsurance ? String(photoVehicleInsurance) : null,
    photoLicenseFront: photoLicenseFront ? String(photoLicenseFront) : null,
    photoLicenseBack: photoLicenseBack ? String(photoLicenseBack) : null,
    photoVehicleFront: photoVehicleFront ? String(photoVehicleFront) : null,
    photoVehicleSide: photoVehicleSide ? String(photoVehicleSide) : null,
    photoLicensePlate: photoLicensePlate ? String(photoLicensePlate) : null,
    facePhotoFront: facePhotoFront ? String(facePhotoFront) : null,
    facePhotoLeft: facePhotoLeft ? String(facePhotoLeft) : null,
    facePhotoRight: facePhotoRight ? String(facePhotoRight) : null,
    facePhotoHoldingId: holdingId,
    photoVehicleBack: photoVehicleBack ? String(photoVehicleBack) : null,
    insuranceNumber: insuranceNumber ? String(insuranceNumber).trim().slice(0, 80) : null,
    selfiePhotoUrl: selfiePhotoUrl ? String(selfiePhotoUrl) : holdingId,
    bankName: bankName ? String(bankName).trim().slice(0, 120) : null,
    bankAccountName: bankAccountName ? String(bankAccountName).trim().slice(0, 120) : null,
    bankAccountNumber: bankAccountNumber ? String(bankAccountNumber).trim().slice(0, 60) : null,
    preferredPaymentMethod: preferredPaymentMethod ? String(preferredPaymentMethod) : null,
    workZones: workZones ? JSON.stringify(workZones) : null,
    workHours: workHours ? JSON.stringify(workHours) : null,
    maxDeliveryKm: maxDeliveryKm ? Number(maxDeliveryKm) : null,
    residentialDepartment: residentialDepartment ? String(residentialDepartment).trim().slice(0, 80) : null,
    docsNeedReview: docsNeedReview === true
      || isUncertainDriverPhotoAssignment({
        photoNationalId: nationalId,
        photoIdSelfie: idSelfie,
        facePhotoHoldingId: holdingId,
      }),
    updatedAt: new Date(),
  };
  return values;
}

// POST /api/delivery/application/upload — private driver KYC document (owner-scoped)
router.post(
  "/delivery/application/upload",
  requireAuth,
  (req, res, next) => {
    driverDocUpload.single("file")(req, res, (err: any) => {
      if (err) {
        res.status(400).json({ error: err?.message || "Upload failed" });
        return;
      }
      next();
    });
  },
  async (req, res): Promise<void> => {
    if (!req.file) {
      res.status(400).json({ error: "No file provided" });
      return;
    }
    try {
      const uploaded = await uploadDriverDocument(req.userId!, req.file.buffer, req.file.mimetype);
      res.status(201).json({ url: uploaded.url, key: uploaded.key, field: req.body?.field || null });
    } catch (err: any) {
      req.log?.error?.({ err }, "driver doc upload failed");
      res.status(500).json({ error: err?.message || "Upload failed" });
    }
  },
);

// GET /api/delivery/application/document?key= — owner or authorized admin only
router.get("/delivery/application/document", requireAuth, async (req, res): Promise<void> => {
  await serveDriverDocument(req, res);
});

// PUT /api/delivery/application/draft — save/resume incomplete draft (no doc gate)
router.put("/delivery/application/draft", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const country = req.user?.country ?? null;
  if (!country) {
    res.status(400).json({ error: "A valid marketplace country is required", code: "INVALID_COUNTRY" });
    return;
  }

  const apps = await db
    .select()
    .from(driverApplicationsTable)
    .where(eq(driverApplicationsTable.userId, userId))
    .orderBy(desc(driverApplicationsTable.createdAt))
    .limit(5);

  const blocking = apps.find((a) => ["pending", "approved"].includes(a.status));
  if (blocking) {
    res.status(409).json({
      error: "Application already submitted",
      code: "ALREADY_SUBMITTED",
      status: blocking.status,
      application: blocking,
    });
    return;
  }

  const editable = apps.find((a) => ["draft", "needs_changes", "rejected"].includes(a.status));
  const values = buildApplicationValues(userId, country, req.body, "draft");

  let app;
  if (editable) {
    [app] = await db
      .update(driverApplicationsTable)
      .set({
        ...values,
        status: editable.status === "needs_changes" ? "needs_changes" : "draft",
        allowEdit: false,
      } as any)
      .where(eq(driverApplicationsTable.id, editable.id))
      .returning();
  } else {
    [app] = await db.insert(driverApplicationsTable).values(values as any).returning();
  }

  res.json({
    application: app,
    applicationId: `DRV-${String(app.id).padStart(10, "0")}`,
    draft: true,
    saved: true,
  });
});

// POST /api/delivery/apply — submit for review (pending) after Haiti doc validation
router.post("/delivery/apply", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const country = req.user?.country ?? null;
  const lang = String(req.headers["accept-language"] || req.body?.lang || "en").slice(0, 2).toLowerCase();

  if (country !== "Haiti") {
    res.status(400).json({ error: "Flexa drivers operate only in Haiti", code: "COUNTRY_REQUIRED" });
    return;
  }

  const apps = await db
    .select()
    .from(driverApplicationsTable)
    .where(eq(driverApplicationsTable.userId, userId))
    .orderBy(desc(driverApplicationsTable.createdAt))
    .limit(5);

  if (apps.some((a) => ["pending", "approved"].includes(a.status))) {
    const hit = apps.find((a) => ["pending", "approved"].includes(a.status))!;
    res.status(409).json({
      error: "Application already submitted",
      code: "ALREADY_SUBMITTED",
      status: hit.status,
      applicationId: `DRV-${String(hit.id).padStart(10, "0")}`,
    });
    return;
  }

  const {
    firstName, lastName, dateOfBirth, city,
    whatsappNumber, callPhone, vehicleType, acceptedTerms,
    photoNationalId, facePhotoHoldingId, photoLicenseFront, photoVehicleRegistration,
  } = req.body;

  if (!firstName || !lastName || !city || !(whatsappNumber || callPhone)) {
    res.status(400).json({ error: "Missing required fields", code: "MISSING_FIELDS" });
    return;
  }

  if (acceptedTerms !== true && acceptedTerms !== "true") {
    res.status(400).json({
      error: lang === "ht"
        ? "Ou dwe aksepte règleman chofè yo"
        : lang === "fr"
          ? "Veuillez accepter les règles chauffeur"
          : "Please accept the driver terms",
      code: "TERMS_REQUIRED",
    });
    return;
  }

  if (dateOfBirth) {
    const dob = new Date(String(dateOfBirth));
    if (!Number.isNaN(dob.getTime())) {
      const age = (Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000);
      if (age < 18) {
        res.status(400).json({
          error: lang === "ht" ? "Ou dwe gen omwen 18 an" : "Applicants must be at least 18 years old",
          code: "AGE_REQUIRED",
        });
        return;
      }
    }
  }

  const docSnapshot = {
    photoNationalId: photoNationalId || null,
    facePhotoHoldingId: facePhotoHoldingId || null,
    photoLicenseFront: photoLicenseFront || null,
    photoVehicleRegistration: photoVehicleRegistration || null,
  };
  const missing = findMissingDriverDocs(docSnapshot, vehicleType);
  if (missing.length > 0) {
    // Persist as draft so the driver does not lose progress
    const draftValues = buildApplicationValues(userId, country, req.body, "draft");
    const editableDraft = apps.find((a) => ["draft", "needs_changes", "rejected"].includes(a.status));
    if (editableDraft) {
      await db
        .update(driverApplicationsTable)
        .set({
          ...draftValues,
          status: editableDraft.status === "needs_changes" ? "needs_changes" : "draft",
        } as any)
        .where(eq(driverApplicationsTable.id, editableDraft.id));
    } else {
      await db.insert(driverApplicationsTable).values(draftValues as any);
    }
    const names = missing.join(", ");
    res.status(400).json({
      error: lang === "ht"
        ? `Dokiman manke: ${names}`
        : lang === "fr"
          ? `Documents manquants : ${names}`
          : `Missing documents: ${names}`,
      code: "MISSING_DOCUMENTS",
      missingDocuments: missing,
      status: "draft",
    });
    return;
  }

  // Cars: license photo must be uploaded and belong to this applicant
  const vt = String(vehicleType || "").toLowerCase();
  if (vt === "car") {
    const ok = await documentBelongsToApplicant(userId, photoLicenseFront);
    if (!ok) {
      res.status(400).json({
        error: lang === "ht"
          ? "Foto lisans lan pa asosye ak dosye ou. Tanpri monte lisans lan ankò."
          : lang === "fr"
            ? "La photo du permis n'est pas associée à votre dossier. Veuillez la téléverser à nouveau."
            : "License photo is not associated with your application. Please upload it again.",
        code: "LICENSE_NOT_ASSOCIATED",
        missingDocuments: [{ code: "license_front", field: "photoLicenseFront", label: lang === "ht" ? "Lisans chofè" : "Driver's license" }],
        status: "draft",
      });
      return;
    }
  }

  const values = buildApplicationValues(userId, country, req.body, "pending");
  (values as any).docsNeedReview = false;
  const editable = apps.find((a) => ["draft", "needs_changes", "rejected"].includes(a.status));

  let app;
  if (editable) {
    [app] = await db
      .update(driverApplicationsTable)
      .set({ ...values, status: "pending", allowEdit: false, reviewedAt: null, adminNote: null } as any)
      .where(eq(driverApplicationsTable.id, editable.id))
      .returning();
  } else {
    [app] = await db.insert(driverApplicationsTable).values(values as any).returning();
  }

  await safeNotify({
    actorId: userId,
    userId,
    type: "driver_application_submitted",
    isRead: false,
    message: "Your Flexa Market driver application was submitted and is pending review.",
  }, req.log);

  const appId = `DRV-${String(app.id).padStart(10, "0")}`;
  res.status(201).json({ application: app, applicationId: appId, status: "pending" });
});

// ── Admin: Driver Application Management ──────────────────────────────────────

// GET /api/admin/delivery/applications
router.get("/admin/delivery/applications", requireAdmin, async (req, res): Promise<void> => {
  const { status } = req.query;
  const admin = req.user as any;
  const scopeConds = driverAppScopeConditions(admin);

  const conditions: any[] = [];
  if (status) conditions.push(eq(driverApplicationsTable.status, String(status)));
  const country = typeof req.query.country === "string" ? req.query.country.trim() : "";
  if (country && country !== "all") conditions.push(eq(driverApplicationsTable.country, country));
  conditions.push(...scopeConds);

  const apps = await db
    .select({
      id: driverApplicationsTable.id,
      userId: driverApplicationsTable.userId,
      status: driverApplicationsTable.status,
      firstName: driverApplicationsTable.firstName,
      lastName: driverApplicationsTable.lastName,
      city: driverApplicationsTable.city,
      country: driverApplicationsTable.country,
      vehicleType: driverApplicationsTable.vehicleType,
      whatsappNumber: driverApplicationsTable.whatsappNumber,
      callPhone: driverApplicationsTable.callPhone,
      phoneBrand: driverApplicationsTable.phoneBrand,
      phoneModel: driverApplicationsTable.phoneModel,
      phoneOs: driverApplicationsTable.phoneOs,
      hasSmartphone: driverApplicationsTable.hasSmartphone,
      hasStableInternet: driverApplicationsTable.hasStableInternet,
      hasFastPhone: driverApplicationsTable.hasFastPhone,
      photoFront: driverApplicationsTable.photoFront,
      photoSide: driverApplicationsTable.photoSide,
      photoBody: driverApplicationsTable.photoBody,
      photoIdSelfie: driverApplicationsTable.photoIdSelfie,
      photoNationalId: (driverApplicationsTable as any).photoNationalId,
      docsNeedReview: (driverApplicationsTable as any).docsNeedReview,
      photoVehicleRegistration: driverApplicationsTable.photoVehicleRegistration,
      photoVehicleInsurance: driverApplicationsTable.photoVehicleInsurance,
      photoLicenseFront: driverApplicationsTable.photoLicenseFront,
      photoLicenseBack: driverApplicationsTable.photoLicenseBack,
      photoVehicleFront: driverApplicationsTable.photoVehicleFront,
      photoVehicleSide: driverApplicationsTable.photoVehicleSide,
      photoLicensePlate: driverApplicationsTable.photoLicensePlate,
      photoVehicleBack: (driverApplicationsTable as any).photoVehicleBack,
      facePhotoFront: driverApplicationsTable.facePhotoFront,
      facePhotoLeft: driverApplicationsTable.facePhotoLeft,
      facePhotoRight: driverApplicationsTable.facePhotoRight,
      facePhotoHoldingId: driverApplicationsTable.facePhotoHoldingId,
      selfiePhotoUrl: (driverApplicationsTable as any).selfiePhotoUrl,
      workZones: (driverApplicationsTable as any).workZones,
      workHours: (driverApplicationsTable as any).workHours,
      maxDeliveryKm: (driverApplicationsTable as any).maxDeliveryKm,
      bankName: (driverApplicationsTable as any).bankName,
      bankAccountName: (driverApplicationsTable as any).bankAccountName,
      bankAccountNumber: (driverApplicationsTable as any).bankAccountNumber,
      preferredPaymentMethod: (driverApplicationsTable as any).preferredPaymentMethod,
      insuranceNumber: (driverApplicationsTable as any).insuranceNumber,
      residentialDepartment: (driverApplicationsTable as any).residentialDepartment,
      adminNote: driverApplicationsTable.adminNote,
      dateOfBirth: driverApplicationsTable.dateOfBirth,
      address: driverApplicationsTable.address,
      internetProvider: driverApplicationsTable.internetProvider,
      vehicleBrand: driverApplicationsTable.vehicleBrand,
      vehicleModel: driverApplicationsTable.vehicleModel,
      vehicleYear: driverApplicationsTable.vehicleYear,
      vehicleColor: driverApplicationsTable.vehicleColor,
      licensePlateNumber: driverApplicationsTable.licensePlateNumber,
      licenseNumber: driverApplicationsTable.licenseNumber,
      licenseExpiry: driverApplicationsTable.licenseExpiry,
      createdAt: driverApplicationsTable.createdAt,
      updatedAt: driverApplicationsTable.updatedAt,
      userName: usersTable.name,
      userAvatar: usersTable.avatar,
      userEmail: usersTable.email,
    })
    .from(driverApplicationsTable)
    .leftJoin(usersTable, eq(driverApplicationsTable.userId, usersTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(driverApplicationsTable.createdAt))
    .limit(200);

  res.json({ applications: apps });
});

// PATCH /api/admin/delivery/applications/:id/approve
router.patch("/admin/delivery/applications/:id/approve", requireAdmin, async (req, res): Promise<void> => {
  const appId = parseInt(String(req.params.id), 10);
  const adminId = req.userId!;
  const admin = req.user as any;
  const { adminNote, vehicleType } = req.body ?? {};

  if (!Number.isSafeInteger(appId) || appId <= 0 || String(appId) !== req.params.id) {
    res.status(400).json({ error: "Invalid application ID" }); return;
  }
  const result = await db.transaction(async tx => {
    const [app] = await tx.select().from(driverApplicationsTable)
      .where(eq(driverApplicationsTable.id, appId)).for("update");
    if (!app) return { status: 404, error: "Application not found" } as const;
    const scopeErr = assertDriverAppInScope(admin, app.country);
    if (scopeErr) return { status: 403, error: scopeErr } as const;
    if (!["pending", "submitted", "under_review"].includes(app.status)) {
      return { status: 409, error: "Application is not awaiting review" } as const;
    }
    await tx
      .update(driverApplicationsTable)
      .set({ status: "approved", adminNote: adminNote ?? null, reviewedById: adminId, reviewedAt: new Date() })
      .where(eq(driverApplicationsTable.id, appId));

    // Create driver record (copy vehicle fields from application)
    const existing = await tx.select({ id: driversTable.id }).from(driversTable).where(eq(driversTable.userId, app.userId)).limit(1);
    const vehicleFields = {
      vehicleType: vehicleType ?? app.vehicleType ?? null,
      vehicleBrand: (app as any).vehicleBrand ?? null,
      vehicleModel: (app as any).vehicleModel ?? null,
      vehicleYear: (app as any).vehicleYear ?? null,
      vehicleColor: (app as any).vehicleColor ?? null,
      licensePlateNumber: (app as any).licensePlateNumber ?? null,
      photoFront: app.photoFront ?? null,
      photoSide: app.photoSide ?? null,
      facePhotoFront: (app as any).facePhotoFront ?? null,
      facePhotoLeft: (app as any).facePhotoLeft ?? null,
      facePhotoRight: (app as any).facePhotoRight ?? null,
      facePhotoHoldingId: (app as any).facePhotoHoldingId ?? null,
    };
    if (existing.length === 0) {
      await tx.insert(driversTable).values({
        userId: app.userId,
        applicationId: appId,
        status: "active",
        country: app.country,
        city: app.city,
        ...vehicleFields,
      });
    } else {
      await tx.update(driversTable).set({ status: "active", ...vehicleFields }).where(eq(driversTable.userId, app.userId));
    }

    return { app };
  });
  if (result.status !== undefined) { res.status(result.status).json({ error: result.error }); return; }
  const { app } = result;

  // Notify driver
  await safeNotify({
      actorId: app.userId,
      userId: app.userId,
    type: "driver_approved",
    isRead: false,
    }, req.log);

  res.json({ success: true });
});

// PATCH /api/admin/delivery/applications/:id/reject
router.patch("/admin/delivery/applications/:id/reject", requireAdmin, async (req, res): Promise<void> => {
  const appId = parseInt(String(req.params.id), 10);
  const adminId = req.userId!;
  const admin = req.user as any;
  const { allowEdit } = req.body ?? {};
  const adminNote = req.body?.adminNote ?? req.body?.reason;

  if (!Number.isSafeInteger(appId) || appId <= 0 || String(appId) !== req.params.id) {
    res.status(400).json({ error: "Invalid application ID" }); return;
  }
  const result = await db.transaction(async tx => {
    const [app] = await tx.select().from(driverApplicationsTable)
      .where(eq(driverApplicationsTable.id, appId)).for("update");
    if (!app) return { status: 404, error: "Application not found" } as const;
    const scopeErr = assertDriverAppInScope(admin, app.country);
    if (scopeErr) return { status: 403, error: scopeErr } as const;
    if (!["pending", "submitted", "under_review"].includes(app.status)) {
      return { status: 409, error: "Application is not awaiting review" } as const;
    }
    await tx
      .update(driverApplicationsTable)
      .set({ status: "rejected", adminNote: adminNote ?? null, reviewedById: adminId, reviewedAt: new Date(), allowEdit: allowEdit === true })
      .where(eq(driverApplicationsTable.id, appId));

    // Only suspend the driver record for hard rejections (not when edit is allowed)
    if (allowEdit !== true) {
      await tx.update(driversTable).set({ status: "suspended" }).where(eq(driversTable.userId, app.userId));
    }

    return { app };
  });
  if (result.status !== undefined) { res.status(result.status).json({ error: result.error }); return; }
  const { app } = result;

  await safeNotify({
      actorId: adminId,
      userId: app.userId,
    type: "driver_rejected",
    isRead: false,
    }, req.log);

  res.json({ success: true });
});

// PATCH /api/admin/delivery/applications/:id/request-changes
// Single canonical handler (duplicate mid-file registration removed).
router.patch("/admin/delivery/applications/:id/request-changes", requireAdmin, async (req, res): Promise<void> => {
  const appId = parseInt(String(req.params.id), 10);
  const adminId = req.userId!;
  const admin = req.user as any;
  const { adminNote, changesRequestedReason } = req.body;

  const [app] = await db.select().from(driverApplicationsTable).where(eq(driverApplicationsTable.id, appId)).limit(1);
  if (!app) { res.status(404).json({ error: "Application not found" }); return; }
  const scopeErr = assertDriverAppInScope(admin, app.country ?? null);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  await db.update(driverApplicationsTable).set({
    status: "needs_changes",
    adminNote: adminNote ?? null,
    changesRequestedReason: changesRequestedReason ?? null,
    reviewedById: adminId,
    reviewedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(driverApplicationsTable.id, appId));

  await safeNotify({
      actorId: adminId,
      userId: app.userId,
    type: "driver_needs_changes",
    isRead: false,
    }, req.log);

  await logAdminAction(req, {
    actionType: "driver_request_changes",
    actionCategory: "driver",
    description: `Requested changes on driver application #${appId} for ${app.firstName} ${app.lastName}. Reason: ${changesRequestedReason ?? "None"}`,
    targetType: "driver_application",
    targetId: appId,
    targetName: `${app.firstName} ${app.lastName}`,
    beforeState: { status: app.status },
    afterState: { status: "needs_changes", changesRequestedReason },
    riskLevel: "low",
  });

  res.json({ success: true });
});

// PATCH /api/admin/delivery/applications/:id/suspend
router.patch("/admin/delivery/applications/:id/suspend", requireAdmin, async (req, res): Promise<void> => {
  const appId = parseInt(String(req.params.id), 10);
  const adminId = req.userId!;
  const admin = req.user as any;
  const { reason, durationDays } = req.body as { reason?: string; durationDays?: number };

  const [app] = await db.select().from(driverApplicationsTable).where(eq(driverApplicationsTable.id, appId)).limit(1);
  if (!app) { res.status(404).json({ error: "Application not found" }); return; }
  const scopeErr = assertDriverAppInScope(admin, app.country ?? null);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  const now = new Date();
  const suspendedUntil = durationDays && durationDays > 0
    ? new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000)
    : null;

  await db.update(driversTable).set({
    status: "suspended",
    suspensionReason: reason ?? null,
    suspendedUntil,
    suspendedBy: adminId,
    suspendedAt: now,
  }).where(eq(driversTable.userId, app.userId));

  await db.update(driverApplicationsTable).set({ status: "suspended", reviewedById: adminId, reviewedAt: now }).where(eq(driverApplicationsTable.id, appId));

  await safeNotify({
      actorId: adminId,
      userId: app.userId, type: "driver_suspended", isRead: false
    }, req.log);

  res.json({ success: true });
});

// PATCH /api/admin/delivery/applications/:id/unsuspend
router.patch("/admin/delivery/applications/:id/unsuspend", requireAdmin, async (req, res): Promise<void> => {
  const appId = parseInt(String(req.params.id), 10);
  const adminId = req.userId!;
  const admin = req.user as any;

  const [app] = await db.select().from(driverApplicationsTable).where(eq(driverApplicationsTable.id, appId)).limit(1);
  if (!app) { res.status(404).json({ error: "Application not found" }); return; }
  const scopeErr = assertDriverAppInScope(admin, app.country ?? null);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  await db.update(driversTable).set({
    status: "active",
    suspensionReason: null,
    suspendedUntil: null,
    suspendedBy: null,
    suspendedAt: null,
  }).where(eq(driversTable.userId, app.userId));

  await db.update(driverApplicationsTable).set({ status: "approved", reviewedById: adminId, reviewedAt: new Date() }).where(eq(driverApplicationsTable.id, appId));

  await safeNotify({
      actorId: adminId,
      userId: app.userId, type: "driver_unsuspended", isRead: false
    }, req.log);

  res.json({ success: true });
});

// GET /api/delivery/my-suspension — driver checks their own suspension details
router.get("/delivery/my-suspension", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const [driver] = await db
    .select({
      status: driversTable.status,
      suspensionReason: driversTable.suspensionReason,
      suspendedUntil: driversTable.suspendedUntil,
      suspendedAt: driversTable.suspendedAt,
      suspendedBy: driversTable.suspendedBy,
    })
    .from(driversTable)
    .where(eq(driversTable.userId, userId))
    .limit(1);

  if (!driver || driver.status !== "suspended") {
    res.json({ suspended: false });
    return;
  }

  let suspendedByName: string | null = null;
  if (driver.suspendedBy) {
    const [admin] = await db.select({ name: usersTable.name }).from(usersTable).where(eq(usersTable.id, driver.suspendedBy)).limit(1);
    suspendedByName = admin?.name ?? null;
  }

  res.json({
    suspended: true,
    reason: driver.suspensionReason,
    suspendedAt: driver.suspendedAt,
    suspendedUntil: driver.suspendedUntil,
    suspendedByName,
    isPermanent: !driver.suspendedUntil,
  });
});

// ── Browse Deliveries (all auth'd users in delivery countries) ─────────────────

// GET /api/delivery/browse — lets any authenticated user browse available
// deliveries regardless of driver status. Returns a driverCta so the frontend
// can render the correct call-to-action per user state without a second request.
// Admins/super-admins bypass country restriction and can pass ?country= to filter.
router.get("/delivery/browse", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const userCountry = req.user?.country ?? null;
  const isAdmin = !!(req.user?.isAdmin || req.user?.isSuperAdmin);
  const isSuperAdmin = !!(req.user?.isSuperAdmin);
  const adminScopeCountry = (req.user as any)?.adminScopeCountry ?? null;

  // ── Admin path: bypass country gate, use ?country= param ──────────────────
  if (isAdmin) {
    const reqCountry = req.query.country ? String(req.query.country) : null;

    // Zone admin scope enforcement: if admin has a country scope and isn't super,
    // they can only see their own scope country
    let effectiveCountry: string | null = reqCountry;
    if (!isSuperAdmin && adminScopeCountry) {
      effectiveCountry = adminScopeCountry;
    }

    const conditions: any[] = [
      or(sql`${deliveriesTable.status} <> 'waiting'`, autoPartsDispatchable()),
      inArray(deliveriesTable.status, ["waiting", "driver_assigned", "arrived_pickup", "picked_up", "on_the_way", "arrived", "seller_delivering", "seller_arrived"]),
      or(
        and(
          isNull(deliveriesTable.transactionId),
          or(
            isNotNull(deliveriesTable.autopartsOrderId),
            isNotNull(deliveriesTable.wholesaleOrderId),
          ),
        ),
        notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
      ),
      or(
        eq(deliveriesTable.deliveryMethod, "motorcycle"),
        eq(deliveriesTable.deliveryMethod, "car"),
      ),
    ];
    if (effectiveCountry && effectiveCountry !== "all") {
      conditions.push(eq(deliveriesTable.country, effectiveCountry));
    }

    const buyerTable = alias(usersTable, "buyer");
    const rows = await db
      .select({
        id: deliveriesTable.id,
        deliveryMethod: deliveriesTable.deliveryMethod,
        pickupAddress: deliveriesTable.pickupAddress,
        pickupCity: deliveriesTable.pickupCity,
        deliveryAddress: deliveriesTable.deliveryAddress,
        deliveryCity: deliveriesTable.deliveryCity,
        country: deliveriesTable.country,
        status: deliveriesTable.status,
        feeUsd: deliveriesTable.feeUsd,
        feeLocal: deliveriesTable.feeLocal,
        distanceKm: deliveriesTable.distanceKm,
        tipUsd: deliveriesTable.tipUsd,
        currency: deliveriesTable.currency,
        sellerNote: deliveriesTable.sellerNote,
        speedTier: deliveriesTable.speedTier,
        transactionIdNum: deliveriesTable.transactionId,
        createdAt: deliveriesTable.createdAt,
        buyerPhone: buyerTable.phone,
        buyerName: buyerTable.name,
        paymentMethod: transactionsTable.paymentMethod,
        listingTitle: listingsTable.title,
        listingImages: listingsTable.images,
      })
      .from(deliveriesTable)
      .leftJoin(buyerTable, eq(deliveriesTable.buyerId, buyerTable.id))
      .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
      .leftJoin(listingsTable, sql`${listingsTable.id} = COALESCE(${deliveriesTable.listingId}, ${transactionsTable.listingId})`)
      .where(and(...conditions))
      .orderBy(desc(deliveriesTable.createdAt))
      .limit(500);

    const htgRateAdmin = await getExchangeRate().catch(() => 130);
    const deliveries = rows.map(({ listingImages, ...d }) => {
      const listingImage = Array.isArray(listingImages) && listingImages.length > 0 ? listingImages[0] : null;
      if (d.feeUsd != null) {
        return { ...d, listingImage, distanceFromDriverKm: null, driverEarnings: Math.round(d.feeUsd * DRIVER_COMMISSION_PCT * 100) / 100 };
      }
      if (d.pickupCity && d.deliveryCity && d.country && d.deliveryMethod && d.deliveryMethod !== "self") {
        const calc = calculateDeliveryPrice(d.pickupCity, d.deliveryCity, d.country, d.deliveryMethod, htgRateAdmin);
        return { ...d, listingImage, distanceFromDriverKm: null, feeUsd: calc.feeUsd, feeLocal: calc.feeLocal, distanceKm: calc.distanceKm, driverEarnings: calc.driverEarningsUsd, currency: calc.currency };
      }
      return { ...d, listingImage, distanceFromDriverKm: null, driverEarnings: null };
    });

    res.json({
      deliveries,
      driverCta: "approved" as const,   // admins see full details
      isApprovedDriver: false,
      isAdminView: true,
      driverHasGps: false,
      driverCommune: null,
      rejectedAllowEdit: false,
      rejectedAdminNote: null,
      effectiveCountry,
      adminScopeCountry,
    });
    return;
  }

  // ── Regular user / driver path ─────────────────────────────────────────────
  if (!userCountry) {
    res.status(400).json({ error: "Profile country is required for delivery browse" });
    return;
  }
  const browseCountry = userCountry;
  const [driver] = await db
    .select({
      status: driversTable.status,
      latitude: driversTable.latitude,
      longitude: driversTable.longitude,
      commune: driversTable.commune,
      department: driversTable.department,
      workZones: driversTable.workZones,
      isOnline: driversTable.isOnline,
    })
    .from(driversTable).where(eq(driversTable.userId, userId)).limit(1);

  const [app] = await db
    .select({ status: driverApplicationsTable.status, allowEdit: driverApplicationsTable.allowEdit, adminNote: driverApplicationsTable.adminNote })
    .from(driverApplicationsTable).where(eq(driverApplicationsTable.userId, userId))
    .orderBy(desc(driverApplicationsTable.createdAt)).limit(1);

  let driverCta: "none" | "pending" | "approved" | "rejected" | "suspended" = "none";
  if (driver?.status === "active") driverCta = "approved";
  else if (driver?.status === "suspended") driverCta = "suspended";
  else if (app?.status === "pending") driverCta = "pending";
  else if (app?.status === "rejected") driverCta = "rejected";
  const rejectedAllowEdit = app?.status === "rejected" ? (app?.allowEdit ?? false) : false;
  const rejectedAdminNote = app?.status === "rejected" ? (app?.adminNote ?? null) : null;

  const driverLat = driver?.latitude;
  const driverLng = driver?.longitude;
  const driverCommune    = driver?.commune    ?? null;
  const driverDepartment = driver?.department ?? null;
  const driverWorkZones  = parseWorkZonesJson(driver?.workZones);
  const driverIsOnline   = driver?.isOnline ?? false;

  // Offline approved drivers keep active jobs elsewhere but do not receive new pool offers.
  let locationFilter: ReturnType<typeof sql> | undefined;
  if (driverCta === "approved") {
    if (!driverIsOnline) {
      locationFilter = sql`FALSE`;
    } else {
      locationFilter = buildDriverZoneFilter({
        department: driverDepartment,
        commune: driverCommune,
        workZones: driver?.workZones,
      });
    }
  }

  const buyerAlias = alias(usersTable, "buyer");
  const browseRawRows = await db
    .select({
      id: deliveriesTable.id,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupAddress: deliveriesTable.pickupAddress,
      pickupCity: deliveriesTable.pickupCity,
      deliveryAddress: deliveriesTable.deliveryAddress,
      deliveryCity: deliveriesTable.deliveryCity,
      country: deliveriesTable.country,
      status: deliveriesTable.status,
      feeUsd: deliveriesTable.feeUsd,
      feeLocal: deliveriesTable.feeLocal,
      distanceKm: deliveriesTable.distanceKm,
      tipUsd: deliveriesTable.tipUsd,
      currency: deliveriesTable.currency,
      sellerNote: deliveriesTable.sellerNote,
      speedTier: deliveriesTable.speedTier,
      transactionIdNum: deliveriesTable.transactionId,
      createdAt: deliveriesTable.createdAt,
      buyerPhone: buyerAlias.phone,
      buyerName: buyerAlias.name,
      paymentMethod: transactionsTable.paymentMethod,
      listingTitle: listingsTable.title,
      listingImages: listingsTable.images,
    })
    .from(deliveriesTable)
    .leftJoin(buyerAlias, eq(deliveriesTable.buyerId, buyerAlias.id))
    .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
    .leftJoin(listingsTable, sql`${listingsTable.id} = COALESCE(${deliveriesTable.listingId}, ${transactionsTable.listingId})`)
    .where(and(
      eq(deliveriesTable.status, "waiting"),
      autoPartsDispatchable(),
      or(
        and(
          isNull(deliveriesTable.transactionId),
          or(
            isNotNull(deliveriesTable.autopartsOrderId),
            isNotNull(deliveriesTable.wholesaleOrderId),
          ),
        ),
        notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
      ),
      eq(deliveriesTable.country, browseCountry),
      or(
        eq(deliveriesTable.deliveryMethod, "motorcycle"),
        eq(deliveriesTable.deliveryMethod, "car"),
      ),
      ...(locationFilter ? [locationFilter] : []),
    ))
    .orderBy(sql`${deliveriesTable.tipUsd} DESC NULLS LAST`, desc(deliveriesTable.createdAt))
    .limit(200);

  const rows = browseRawRows.map(({ listingImages, ...d }) => ({
    ...d,
    listingImage: Array.isArray(listingImages) && listingImages.length > 0 ? listingImages[0] : null,
  }));

  type BrowseRow = (typeof rows)[number] & { distanceFromDriverKm: number | null; driverEarnings: number | null };
  let deliveries: BrowseRow[];

  const htgRateBrowse = await getExchangeRate().catch(() => 130);
  const enrichBrowse = (d: (typeof rows)[number]): Omit<BrowseRow, "distanceFromDriverKm"> => {
    if (d.feeUsd != null) return { ...d, driverEarnings: Math.round(d.feeUsd * DRIVER_COMMISSION_PCT * 100) / 100 };
    if (d.pickupCity && d.deliveryCity && d.country && d.deliveryMethod && d.deliveryMethod !== "self") {
      const calc = calculateDeliveryPrice(d.pickupCity, d.deliveryCity, d.country, d.deliveryMethod, htgRateBrowse);
      return { ...d, feeUsd: calc.feeUsd, feeLocal: calc.feeLocal, distanceKm: calc.distanceKm, driverEarnings: calc.driverEarningsUsd, currency: calc.currency };
    }
    return { ...d, driverEarnings: null };
  };

  if (driverCta === "approved" && driverLat != null && driverLng != null) {
    // Sort by distance from driver (closest pickup first)
    const mapped = rows.map(d => {
      const coords = d.pickupCity ? lookupCity(d.pickupCity) : null;
      const dist = coords ? haversineKm(driverLat, driverLng, coords[0], coords[1]) : 999;
      return { ...enrichBrowse(d), _dist: dist, distanceFromDriverKm: null as number | null };
    }).sort((a, b) => a._dist - b._dist);

    deliveries = mapped.slice(0, 50).map(({ _dist, ...d }) => ({ ...d, distanceFromDriverKm: _dist > 0 && _dist < 999 ? Math.round(_dist * 10) / 10 : null }));
  } else {
    deliveries = rows.slice(0, 50).map(d => ({ ...enrichBrowse(d), distanceFromDriverKm: null }));
  }

  res.json({
    deliveries,
    driverCta,
    isApprovedDriver: driverCta === "approved",
    driverHasGps: driverLat != null,
    driverCommune,
    driverDepartment,
    driverWorkZones,
    driverIsOnline,
    rejectedAllowEdit,
    rejectedAdminNote,
  });
});

// ── Available Deliveries (approved drivers, full details incl. seller contact) ──

// GET /api/delivery/available
router.get("/delivery/available", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const isStaffAdmin = !!(req.user?.isAdmin || req.user?.isSuperAdmin);

  const [driver] = await db.select().from(driversTable).where(and(eq(driversTable.userId, userId), eq(driversTable.status, "active"))).limit(1);
  // Staff admins may preview Haiti satellite offers without a driver application.
  if (!driver && isStaffAdmin && req.query.preview === "satellite") {
    res.set("Cache-Control", "private, no-store");
    const skipped = new Set(
      String(req.query.skip ?? "")
        .split(",")
        .filter(Boolean)
        .slice(-50)
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0),
    );
    const htgRateAvail = await getExchangeRate().catch(() => 130);
    const rows = await db
      .select({
        id: deliveriesTable.id,
        pickupAddress: deliveriesTable.pickupAddress,
        pickupCity: deliveriesTable.pickupCity,
        deliveryAddress: deliveriesTable.deliveryAddress,
        deliveryCity: deliveriesTable.deliveryCity,
        country: deliveriesTable.country,
        driverEarnings: deliveriesTable.driverEarnings,
        feeUsd: deliveriesTable.feeUsd,
        feeLocal: deliveriesTable.feeLocal,
        deliveryMethod: deliveriesTable.deliveryMethod,
      })
      .from(deliveriesTable)
      .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
      .where(and(
        eq(deliveriesTable.status, "waiting"),
        autoPartsDispatchable(),
        eq(deliveriesTable.country, "Haiti"),
        or(
        and(
          isNull(deliveriesTable.transactionId),
          or(
            isNotNull(deliveriesTable.autopartsOrderId),
            isNotNull(deliveriesTable.wholesaleOrderId),
          ),
        ),
        notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
      ),
        or(
          eq(deliveriesTable.deliveryMethod, "motorcycle"),
          eq(deliveriesTable.deliveryMethod, "car"),
        ),
      ))
      .orderBy(desc(deliveriesTable.createdAt))
      .limit(50);

    const offer = rows.find((row) => !skipped.has(row.id));
    let earnings: number | null = null;
    if (offer) {
      if (offer.driverEarnings != null) {
        earnings = Math.round(Number(offer.driverEarnings) * htgRateAvail);
      } else if (offer.feeUsd != null) {
        earnings = Math.round(Number(offer.feeUsd) * DRIVER_COMMISSION_PCT * htgRateAvail);
      } else if (offer.pickupCity && offer.deliveryCity && offer.deliveryMethod && offer.deliveryMethod !== "self") {
        const calc = calculateDeliveryPrice(
          offer.pickupCity,
          offer.deliveryCity,
          "Haiti",
          offer.deliveryMethod,
          htgRateAvail,
        );
        earnings = Math.round(calc.driverEarningsUsd * htgRateAvail);
      }
    }
    res.json({
      activeId: undefined,
      isAdminView: true,
      deliveries: offer
        ? [{
            id: offer.id,
            pickupAddress: offer.pickupAddress,
            pickupCity: offer.pickupCity,
            deliveryAddress: offer.deliveryAddress,
            deliveryCity: offer.deliveryCity,
            earningsHtg: earnings,
            preview: await satellitePreview({
              pickupAddress: offer.pickupAddress ?? null,
              pickupCity: offer.pickupCity ?? null,
              deliveryAddress: offer.deliveryAddress ?? null,
              deliveryCity: offer.deliveryCity ?? null,
              country: "Haiti",
            }),
          }]
        : [],
    });
    return;
  }
  if (!driver) { res.status(403).json({ error: "Not an approved driver" }); return; }

  const driverLat        = driver.latitude;
  const driverLng        = driver.longitude;
  const driverCommune    = driver.commune;
  const driverDepartment = driver.department ?? null;

  // Offline drivers do not receive new assignment offers.
  if (!driver.isOnline) {
    res.json({
      deliveries: [],
      offline: true,
      driverCommune,
      driverDepartment,
      driverWorkZones: parseWorkZonesJson(driver.workZones),
    });
    return;
  }

  // ── Build WHERE clause ────────────────────────────────────────────────────
  const zoneFilter = buildDriverZoneFilter({
    department: driverDepartment,
    commune: driverCommune,
    workZones: driver.workZones,
  });

  const baseWhere = and(
    eq(deliveriesTable.status, "waiting"),
    autoPartsDispatchable(),
    or(
        and(
          isNull(deliveriesTable.transactionId),
          or(
            isNotNull(deliveriesTable.autopartsOrderId),
            isNotNull(deliveriesTable.wholesaleOrderId),
          ),
        ),
        notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
      ),
    eq(deliveriesTable.country, driver.country),
    or(
      eq(deliveriesTable.deliveryMethod, "motorcycle"),
      eq(deliveriesTable.deliveryMethod, "car"),
    ),
    zoneFilter,
  );

  const rows = await db
    .select({
      id: deliveriesTable.id,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupAddress: deliveriesTable.pickupAddress,
      pickupCity: deliveriesTable.pickupCity,
      deliveryAddress: deliveriesTable.deliveryAddress,
      deliveryCity: deliveriesTable.deliveryCity,
      country: deliveriesTable.country,
      status: deliveriesTable.status,
      totalAmount: deliveriesTable.totalAmount,
      driverEarnings: deliveriesTable.driverEarnings,
      currency: deliveriesTable.currency,
      feeLocal: deliveriesTable.feeLocal,
      feeUsd: deliveriesTable.feeUsd,
      distanceKm: deliveriesTable.distanceKm,
      tipUsd: deliveriesTable.tipUsd,
      sellerNote: deliveriesTable.sellerNote,
      createdAt: deliveriesTable.createdAt,
      sellerName: usersTable.name,
      sellerAvatar: usersTable.avatar,
      sellerPhone: usersTable.phone,
      listingTitle: listingsTable.title,
      listingImages: listingsTable.images,
    })
    .from(deliveriesTable)
    .leftJoin(usersTable, eq(deliveriesTable.sellerId, usersTable.id))
    .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
    .leftJoin(listingsTable, sql`${listingsTable.id} = COALESCE(${deliveriesTable.listingId}, ${transactionsTable.listingId})`)
    .where(baseWhere)
    .orderBy(sql`${deliveriesTable.tipUsd} DESC NULLS LAST`, desc(deliveriesTable.createdAt))
    .limit(200);

  type WithDist = (typeof rows)[number] & { _distKm: number };
  let deliveries: WithDist[];

  if (driverLat != null && driverLng != null) {
    // Sort by distance from driver GPS — closest pickup first (no radius cap:
    // department filter already scopes the result to the right area)
    deliveries = rows
      .map(d => {
        const coords = d.pickupCity ? lookupCity(d.pickupCity) : null;
        const dist = coords ? haversineKm(driverLat, driverLng, coords[0], coords[1]) : 999;
        return { ...d, _distKm: dist };
      })
      .sort((a, b) => a._distKm - b._distKm)
      .slice(0, 50);
  } else {
    // No GPS — sorted by recency already
    deliveries = rows.map(d => ({ ...d, _distKm: 0 })).slice(0, 50);
  }

  const htgRateAvail = await getExchangeRate().catch(() => 130);
  const result = deliveries.map(({ _distKm, listingImages, ...d }) => {
    const base = {
      ...d,
      listingImage: Array.isArray(listingImages) && listingImages.length > 0 ? listingImages[0] : null,
      distanceFromDriverKm: _distKm > 0 ? Math.round(_distKm * 10) / 10 : null,
    };
    // Auto-calculate fee if missing
    if (base.feeUsd == null && base.pickupCity && base.deliveryCity && base.country && base.deliveryMethod && base.deliveryMethod !== "self") {
      const calc = calculateDeliveryPrice(base.pickupCity, base.deliveryCity, base.country, base.deliveryMethod, htgRateAvail);
      return { ...base, feeUsd: calc.feeUsd, feeLocal: calc.feeLocal, distanceKm: calc.distanceKm, driverEarnings: calc.driverEarningsUsd, currency: calc.currency };
    }
    if (base.driverEarnings == null && base.feeUsd != null) {
      return { ...base, driverEarnings: Math.round(base.feeUsd * DRIVER_COMMISSION_PCT * 100) / 100 };
    }
    return base;
  });

  if (req.query.preview === "satellite") {
    res.set("Cache-Control", "private, no-store");
    const [active] = await db
      .select({ id: deliveriesTable.id })
      .from(deliveriesTable)
      .where(
        and(
          eq(deliveriesTable.driverUserId, userId),
          inArray(deliveriesTable.status, [
            "driver_assigned",
            "arrived_pickup",
            "picked_up",
            "on_the_way",
            "arrived",
          ]),
        ),
      )
      .limit(1);
    if (driver.country !== "Haiti") {
      res.sendStatus(403);
      return;
    }
    const skipped = new Set(
      String(req.query.skip ?? "")
        .split(",")
        .filter(Boolean)
        .slice(-50)
        .map(Number)
        .filter((n) => Number.isFinite(n) && n > 0),
    );
    // Durable declines (additive table) — ignore rows this driver skipped.
    let declinedIds: number[] = [];
    try {
      const declined = await db.execute(sql`
        SELECT delivery_id FROM delivery_offer_skips
        WHERE driver_user_id = ${userId}
        ORDER BY created_at DESC
        LIMIT 100
      `);
      const rows = (declined as any)?.rows ?? (Array.isArray(declined) ? declined : []);
      declinedIds = rows
        .map((r: any) => Number(r.delivery_id))
        .filter((n: number) => Number.isFinite(n));
    } catch {
      /* table may not exist yet pre-migration */
    }
    for (const id of declinedIds) skipped.add(id);

    const offer = active ? undefined : result.find((row) => !skipped.has(row.id));
    res.json({
      activeId: active?.id,
      deliveries: offer
        ? [
            {
              id: offer.id,
              pickupAddress: offer.pickupAddress,
              pickupCity: offer.pickupCity,
              deliveryAddress: offer.deliveryAddress,
              deliveryCity: offer.deliveryCity,
              earningsHtg:
                offer.driverEarnings == null
                  ? null
                  : Math.round(Number(offer.driverEarnings) * htgRateAvail),
              preview: await satellitePreview({
                pickupAddress: offer.pickupAddress ?? null,
                pickupCity: offer.pickupCity ?? null,
                deliveryAddress: offer.deliveryAddress ?? null,
                deliveryCity: offer.deliveryCity ?? null,
                country: offer.country ?? driver.country,
              }),
            },
          ]
        : [],
    });
    return;
  }

  res.json({
    deliveries: result,
    driverHasGps: driverLat != null,
    driverCommune: driverCommune ?? null,
  });
});

// POST /api/delivery/:id/decline — driver skips one offer (does not cancel the order)
router.post("/delivery/:id/decline", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (!Number.isFinite(deliveryId) || deliveryId <= 0) {
    res.status(400).json({ error: "Invalid delivery id" });
    return;
  }
  const [driver] = await db
    .select()
    .from(driversTable)
    .where(and(eq(driversTable.userId, userId), eq(driversTable.status, "active")))
    .limit(1);
  if (!driver) {
    res.status(403).json({ error: "Not an approved driver" });
    return;
  }
  if (driver.country !== "Haiti") {
    res.sendStatus(403);
    return;
  }
  const [delivery] = await db
    .select({ id: deliveriesTable.id, status: deliveriesTable.status, country: deliveriesTable.country })
    .from(deliveriesTable)
    .where(eq(deliveriesTable.id, deliveryId))
    .limit(1);
  if (!delivery || delivery.status !== "waiting" || delivery.country !== "Haiti") {
    res.status(409).json({ error: "Offer unavailable" });
    return;
  }
  try {
    await db.execute(sql`
      INSERT INTO delivery_offer_skips (driver_user_id, delivery_id)
      VALUES (${userId}, ${deliveryId})
      ON CONFLICT (driver_user_id, delivery_id) DO NOTHING
    `);
  } catch {
    /* non-fatal if migration not applied yet — client still keeps session skip */
  }
  res.json({ ok: true, deliveryId });
});

// GET /api/delivery/my — driver's active deliveries
router.get("/delivery/my", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  const sellerUser = alias(usersTable, "seller_user");
  const buyerUser  = alias(usersTable, "buyer_user");

  const rows = await db
    .select({
      id: deliveriesTable.id,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupAddress: deliveriesTable.pickupAddress,
      pickupCity: deliveriesTable.pickupCity,
      deliveryAddress: deliveriesTable.deliveryAddress,
      deliveryCity: deliveriesTable.deliveryCity,
      country: deliveriesTable.country,
      status: deliveriesTable.status,
      totalAmount: deliveriesTable.totalAmount,
      driverEarnings: deliveriesTable.driverEarnings,
      currency: deliveriesTable.currency,
      feeUsd: deliveriesTable.feeUsd,
      feeLocal: deliveriesTable.feeLocal,
      distanceKm: deliveriesTable.distanceKm,
      acceptedAt: deliveriesTable.acceptedAt,
      pickedUpAt: deliveriesTable.pickedUpAt,
      deliveredAt: deliveriesTable.deliveredAt,
      arrivedAt: deliveriesTable.arrivedAt,
      buyerAbsentAt: deliveriesTable.buyerAbsentAt,
      buyerRescheduleDeadline: deliveriesTable.buyerRescheduleDeadline,
      rescheduleCount: deliveriesTable.rescheduleCount,
      holdAmountUsd: deliveriesTable.holdAmountUsd,
      // Never select returnCode for driver list — seller provides it verbally.
      returnFeeUsd: deliveriesTable.returnFeeUsd,
      failedPickupAt: deliveriesTable.failedPickupAt,
      transactionId: deliveriesTable.transactionId,
      createdAt: deliveriesTable.createdAt,
      pickupPhotoUrl:  deliveriesTable.pickupPhotoUrl,
      dropoffPhotoUrl: deliveriesTable.dropoffPhotoUrl,
      sellerName: sellerUser.name,
      sellerPhone: sellerUser.phone,
      buyerName: buyerUser.name,
      buyerPhone: buyerUser.phone,
      listingTitle: listingsTable.title,
      listingImages: listingsTable.images,
    })
    .from(deliveriesTable)
    .leftJoin(sellerUser, eq(deliveriesTable.sellerId, sellerUser.id))
    .leftJoin(buyerUser,  eq(deliveriesTable.buyerId,  buyerUser.id))
    .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
    .leftJoin(listingsTable, sql`${listingsTable.id} = COALESCE(${deliveriesTable.listingId}, ${transactionsTable.listingId})`)
    .where(eq(deliveriesTable.driverUserId, userId))
    .orderBy(desc(deliveriesTable.createdAt))
    .limit(30);

  const deliveries = rows.map(({ listingImages, ...d }) => ({
    ...d,
    listingImage: Array.isArray(listingImages) && listingImages.length > 0 ? listingImages[0] : null,
  }));

  res.json({ deliveries });
});

// GET /api/delivery/:id/driver-view — assigned driver detail (never returns verification PIN)
router.get("/delivery/:id/driver-view", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (!Number.isFinite(deliveryId)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const sellerUser = alias(usersTable, "seller_user");
  const buyerUser = alias(usersTable, "buyer_user");

  const [row] = await db
    .select({
      id: deliveriesTable.id,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupAddress: deliveriesTable.pickupAddress,
      pickupCity: deliveriesTable.pickupCity,
      deliveryAddress: deliveriesTable.deliveryAddress,
      deliveryCity: deliveriesTable.deliveryCity,
      country: deliveriesTable.country,
      status: deliveriesTable.status,
      totalAmount: deliveriesTable.totalAmount,
      driverEarnings: deliveriesTable.driverEarnings,
      currency: deliveriesTable.currency,
      feeUsd: deliveriesTable.feeUsd,
      feeLocal: deliveriesTable.feeLocal,
      distanceKm: deliveriesTable.distanceKm,
      sellerNote: deliveriesTable.sellerNote,
      acceptedAt: deliveriesTable.acceptedAt,
      pickedUpAt: deliveriesTable.pickedUpAt,
      deliveredAt: deliveriesTable.deliveredAt,
      arrivedAt: deliveriesTable.arrivedAt,
      transactionId: deliveriesTable.transactionId,
      createdAt: deliveriesTable.createdAt,
      driverUserId: deliveriesTable.driverUserId,
      sellerName: sellerUser.name,
      sellerPhone: sellerUser.phone,
      buyerName: buyerUser.name,
      buyerPhone: buyerUser.phone,
      listingTitle: listingsTable.title,
      listingImages: listingsTable.images,
      orderAmount: transactionsTable.amount,
      orderCurrency: transactionsTable.currency,
    })
    .from(deliveriesTable)
    .leftJoin(sellerUser, eq(deliveriesTable.sellerId, sellerUser.id))
    .leftJoin(buyerUser, eq(deliveriesTable.buyerId, buyerUser.id))
    .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
    .leftJoin(listingsTable, sql`${listingsTable.id} = COALESCE(${deliveriesTable.listingId}, ${transactionsTable.listingId})`)
    .where(eq(deliveriesTable.id, deliveryId))
    .limit(1);

  if (!row) { res.status(404).json({ error: "Delivery not found" }); return; }
  if (row.driverUserId !== userId) {
    res.status(403).json({ error: "Not your delivery" });
    return;
  }

  const { listingImages, driverUserId: _du, ...rest } = row;
  const htgRate = await getExchangeRate().catch(() => 130);
  const earningsHtg =
    rest.feeLocal != null && rest.feeUsd != null && rest.feeUsd > 0 && rest.driverEarnings != null
      ? Math.round((rest.driverEarnings / rest.feeUsd) * rest.feeLocal)
      : rest.driverEarnings != null
        ? Math.round(rest.driverEarnings * htgRate)
        : null;

  res.json({
    delivery: {
      ...rest,
      listingImage: Array.isArray(listingImages) && listingImages.length > 0 ? listingImages[0] : null,
      orderRef: rest.transactionId ? `#FM-${String(rest.transactionId).padStart(6, "0")}` : `#FL-${rest.id}`,
      driverEarningsHtg: earningsHtg,
      // Explicitly never expose verificationCode to drivers via this endpoint
      pinRequired: rest.country === "Haiti",
    },
  });
});

// ─── Delivery state machine (server-side transition guard) ──────────────────
// Canonical, ordered delivery lifecycle. A driver may only advance a delivery
// ONE legal step forward — no skipping ahead and no going backward. Every other
// state change (accept, code verification → delivered, driver-cancel, buyer
// absent, admin/buyer cancel) is owned by its own dedicated, separately-guarded
// endpoint and is intentionally NOT reachable through PATCH /delivery/:id/status.
//
// "arrived_pickup" is the spec's "Arrived at Pickup" step (driver reached the
// merchant). The current driver UI advances driver_assigned → picked_up
// directly, so BOTH paths are allowed until the new driver screens ship.
const DRIVER_STATUS_TRANSITIONS: Record<string, string[]> = {
  driver_assigned: ["arrived_pickup", "picked_up"],
  arrived_pickup:  ["picked_up"],
  picked_up:       ["on_the_way"],
  on_the_way:      ["arrived"],
};

function canDriverAdvance(from: string, to: string): boolean {
  return (DRIVER_STATUS_TRANSITIONS[from] ?? []).includes(to);
}

// POST /api/delivery/:id/accept — driver accepts a delivery
router.post("/delivery/:id/accept", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);

  const [driver] = await db.select().from(driversTable).where(and(eq(driversTable.userId, userId), eq(driversTable.status, "active"))).limit(1);
  if (!driver) { res.status(403).json({ error: "Not an approved driver" }); return; }
  if (!driver.isOnline) {
    res.status(403).json({ error: "Go online to accept new deliveries" });
    return;
  }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Delivery not found" }); return; }
  if (delivery.status !== "waiting") { res.status(409).json({ error: "Delivery already taken" }); return; }

  const code = genCode();
  const pinSecurity = freshPinSecurityFields();

  const [updated] = await db.transaction(async (tx) => {
    // Serialize competing requests from the same driver before reading active jobs.
    const [locked] = await tx
      .select()
      .from(driversTable)
      .where(eq(driversTable.id, driver.id))
      .for("update");
    if (!locked?.isOnline || locked.country !== "Haiti" || locked.status !== "active") return [];
    if (locked.country === "Haiti") {
      const [busy] = await tx
        .select({ id: deliveriesTable.id })
        .from(deliveriesTable)
        .where(
          and(
            eq(deliveriesTable.driverUserId, userId),
            inArray(deliveriesTable.status, [
              "driver_assigned",
              "arrived_pickup",
              "picked_up",
              "on_the_way",
              "arrived",
            ]),
          ),
        )
        .limit(1);
      if (busy) return [];
    }
    const zoneFilter = buildDriverZoneFilter(locked);
    return tx
      .update(deliveriesTable)
      .set({
        driverId: driver.id,
        driverUserId: userId,
        status: "driver_assigned",
        verificationCode: code,
        ...pinSecurity,
        acceptedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(deliveriesTable.id, deliveryId),
          eq(deliveriesTable.status, "waiting"),
          autoPartsDispatchable(),
          eq(deliveriesTable.country, locked.country),
          zoneFilter,
        ),
      )
      .returning();
  });

  if (!updated) { res.status(409).json({ error: "Delivery already taken" }); return; }

  // Notify buyer: driver accepted + reveal verification code immediately
  // The buyer must show this code to the driver upon delivery — it is secret.
  await safeNotify({
      userId: delivery.buyerId,
    actorId: userId,
    type: "driver_assigned",
    isRead: false,
    referenceId: deliveryId,
    message: `Yon chofè aksepte kòmand ou. Kòd sekrè ou: ${code}. Kenbe kòd sa — ba li chofè a SÈLMAN lè li rive ba ou kòmand lan. Pa pataje li ak pèsonn.`,
    }, req.log);

  // Send SMS to buyer with the secret code
  if (delivery.buyerId) {
    const [buyer] = await db
      .select({ phone: usersTable.phone })
      .from(usersTable)
      .where(eq(usersTable.id, delivery.buyerId))
      .limit(1);
    if (buyer?.phone) {
      await sendSms(
        buyer.phone,
        `FLEXA MARKET — Yon chofè aksepte kòmand ou! Kòd sekrè ou: ${code}. Ba li chofè a SÈLMAN lè li rive. Pa pataje li ak pèsonn.`,
      ).catch(() => {});
    }
  }

  // Haiti domestic only: same PIN → Order Details (API) + System Notifications + email
  if (delivery.buyerId && isDomesticHaitiPinDelivery({
    shipToCountry: delivery.country,
    listingCountry: delivery.country,
    deliveryMethod: delivery.deliveryMethod,
    deliveryType: "delivery",
  })) {
    await notifyBuyerHaitiDeliveryPin({
      buyerId: delivery.buyerId,
      code,
      deliveryId,
      orderRef: delivery.transactionId ? `#FM-${String(delivery.transactionId).padStart(6, "0")}` : delivery.trackingNumber,
      deliveryCity: delivery.deliveryCity,
      trackingNumber: delivery.trackingNumber,
      trackingUrl: `https://flexamarket.com/delivery/tracking/${deliveryId}`,
      policy: {
        shipToCountry: delivery.country,
        listingCountry: delivery.country,
        deliveryMethod: delivery.deliveryMethod,
        deliveryType: "delivery",
      },
    }).catch(() => {});
  }

  // Never broadcast the buyer's secret code to a delivery-wide room. The
  // authenticated buyer retrieves it through the ownership-filtered tracking API.
  emitDeliveryStatus(deliveryId, { status: "driver_assigned" });

  // Push the buyer (web + mobile). NEVER include the secret code here —
  // it was delivered securely via SMS + the in-app channels above.
  await pushBoth(
    delivery.buyerId,
    "Flexa Market 🏍️",
    "Yon chofè aksepte kòmand ou! Louvri app la pou wè kòd sekrè ou.",
    { deliveryId, type: "driver_assigned" },
  );

  res.json({
    delivery: {
      ...updated,
      verificationCode: undefined,
    },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// SELLER SELF-DELIVERY — seller delivers their own order when no driver accepts
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/delivery/seller-self — seller's active self-deliveries
router.get("/delivery/seller-self", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const rows = await db
    .select()
    .from(deliveriesTable)
    .where(and(
      eq(deliveriesTable.sellerId, userId),
      inArray(deliveriesTable.status, ["seller_delivering", "seller_arrived"]),
    ))
    .orderBy(desc(deliveriesTable.updatedAt))
    .limit(10);
  res.json({
    deliveries: rows.map(({ verificationCode: _buyerSecret, ...delivery }) => delivery),
  });
});

// POST /api/delivery/:id/seller-accept — seller accepts their own delivery (self-deliver)
router.post("/delivery/:id/seller-accept", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Delivery not found" }); return; }
  if (delivery.sellerId !== userId) { res.status(403).json({ error: "You can only self-deliver your own orders" }); return; }
  if (!DELIVERY_COUNTRIES.includes(delivery.country) || !["motorcycle", "car"].includes(delivery.deliveryMethod)) {
    res.status(400).json({ error: "Seller self-delivery is only available for FM deliveries in Haiti" });
    return;
  }
  if (!(await userHasVerifiedIdentity(userId)).ok) { res.status(403).json({error:"VERIFY_IDENTITY"});return; }
  if (!delivery.transactionId) {
    res.status(409).json({ error: "Self-delivery requires a valid purchase order" });
    return;
  }

  const [order] = await db
    .select({
      buyerId: transactionsTable.userId,
      listingId: transactionsTable.listingId,
      sellerUserId: transactionsTable.sellerUserId,
      paymentStatus: transactionsTable.paymentStatus,
      type: transactionsTable.type,
    })
    .from(transactionsTable)
    .where(eq(transactionsTable.id, delivery.transactionId))
    .limit(1);
  if (!order || order.type !== "purchase" || order.paymentStatus !== "completed" || !order.listingId) {
    res.status(409).json({ error: "Self-delivery requires a completed purchase order" });
    return;
  }

  const [listing] = await db
    .select({ sellerId: listingsTable.sellerId })
    .from(listingsTable)
    .where(eq(listingsTable.id, order.listingId))
    .limit(1);
  const ownershipMatches =
    listing?.sellerId === userId &&
    (order.sellerUserId === null || order.sellerUserId === userId) &&
    order.buyerId === delivery.buyerId &&
    (delivery.listingId === null || delivery.listingId === order.listingId);
  if (!ownershipMatches) {
    res.status(403).json({ error: "You can only self-deliver an order for an item you sold" });
    return;
  }
  if (delivery.status !== "waiting") { res.status(409).json({ error: "Delivery already taken" }); return; }

  const code = genCode();
  const pinSecurity = freshPinSecurityFields();

  const [updated] = await db
    .update(deliveriesTable)
    .set({
      driverUserId: userId, // seller acts as driver — used for auth on status/verify endpoints
      status: "seller_delivering",
      verificationCode: code,
      ...pinSecurity,
      acceptedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(
      eq(deliveriesTable.id, deliveryId),
      eq(deliveriesTable.status, "waiting"),
      autoPartsDispatchable(),
      eq(deliveriesTable.sellerId, userId),
      isNull(deliveriesTable.driverUserId),
    ))
    .returning();

  if (!updated) { res.status(409).json({ error: "Delivery already taken" }); return; }

  // Notify buyer: seller is self-delivering + share code
  await safeNotify({
      referenceId: deliveryId,
      actorId: req.userId!,
      userId: delivery.buyerId,
    type: "driver_assigned",
    isRead: false,
    message: `Machann nan ap fè livrezon li menm. Kòd sekrè ou: ${code}. Montre li kòd sa SÈLMAN lè li rive ba ou kòmand lan.`,
    }, req.log);

  // SMS buyer
  if (delivery.buyerId) {
    const [buyer] = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, delivery.buyerId)).limit(1);
    if (buyer?.phone) {
      await sendSms(buyer.phone, `FLEXA MARKET — Machann nan ap livrezon li menm! Kòd sekrè: ${code}. Montre kòd sa SÈLMAN lè machann rive. Pa pataje.`).catch(() => {});
    }
  }

  if (delivery.buyerId && isDomesticHaitiPinDelivery({
    shipToCountry: delivery.country,
    listingCountry: delivery.country,
    deliveryMethod: delivery.deliveryMethod || "self_delivery",
    deliveryType: "delivery",
  })) {
    await notifyBuyerHaitiDeliveryPin({
      buyerId: delivery.buyerId,
      code,
      deliveryId,
      orderRef: delivery.transactionId ? `#FM-${String(delivery.transactionId).padStart(6, "0")}` : delivery.trackingNumber,
      deliveryCity: delivery.deliveryCity,
      trackingNumber: delivery.trackingNumber,
      trackingUrl: `https://flexamarket.com/delivery/tracking/${deliveryId}`,
      policy: {
        shipToCountry: delivery.country,
        listingCountry: delivery.country,
        deliveryMethod: delivery.deliveryMethod || "self_delivery",
        deliveryType: "delivery",
      },
    }).catch(() => {});
  }

  // The confirmation code is buyer-only. Never return or broadcast it to the
  // seller; the buyer retrieves it through the ownership-filtered tracking API.
  emitDeliveryStatus(deliveryId, { status: "seller_delivering" });

  await pushBoth(
    delivery.buyerId,
    "Flexa Market 🏪",
    "Machann nan ap livrezon li menm! Louvri app la pou wè kòd sekrè ou.",
    { deliveryId, type: "driver_assigned" },
  );

  res.json({
    delivery: {
      ...updated,
      verificationCode: undefined,
    },
  });
});

// PATCH /api/delivery/:id/seller-status — seller updates their self-delivery status
router.patch("/delivery/:id/seller-status", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  const { status } = req.body;

  const ALLOWED: Record<string, string> = {
    seller_delivering: "seller_arrived",
  };

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
   if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.sellerId !== userId || delivery.driverUserId !== userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (!DELIVERY_COUNTRIES.includes(delivery.country) || !["motorcycle", "car"].includes(delivery.deliveryMethod)) {
    res.status(400).json({ error: "Invalid seller self-delivery" });
    return;
  }

  if (!ALLOWED[delivery.status] || ALLOWED[delivery.status] !== status) {
    res.status(400).json({ error: "Invalid transition", from: delivery.status, to: status }); return;
  }

  const [updated] = await db
    .update(deliveriesTable)
    .set({ status, updatedAt: new Date(), ...(status === "seller_arrived" ? { arrivedAt: new Date() } : {}) })
    .where(and(
      eq(deliveriesTable.id, deliveryId),
      eq(deliveriesTable.sellerId, userId),
      eq(deliveriesTable.driverUserId, userId),
      eq(deliveriesTable.status, "seller_delivering"),
    ))
    .returning();
  if (!updated) {
    res.status(409).json({ error: "Delivery status changed. Refresh and try again." });
    return;
  }

  emitDeliveryStatus(deliveryId, { status });

  for (const uid of [delivery.buyerId, delivery.sellerId]) {
    await safeNotify({
      userId: uid,
      actorId: req.userId!,
      type: "delivery_status_update",
      isRead: false,
      referenceId: deliveryId,
      message: status === "seller_arrived"
        ? `Machann nan rive nan adrès ou — montre li kòd konfirmasyon an pou finalise livrezon an.`
        : `Estati livrezon #FL-${deliveryId} mete ajou: ${status}`,
    }, req.log);
  }

  res.json({ delivery: updated });
});

// POST /api/delivery/:id/seller-verify-code — seller enters buyer's code → record delivery and schedule settlement
router.post("/delivery/:id/seller-verify-code", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  const { code } = req.body;

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.sellerId !== userId || delivery.driverUserId !== userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (!DELIVERY_COUNTRIES.includes(delivery.country) || !["motorcycle", "car"].includes(delivery.deliveryMethod)) {
    res.status(400).json({ error: "Invalid seller self-delivery" });
    return;
  }

  if (delivery.status === "delivered" || delivery.codeVerifiedAt !== null) {
    res.status(409).json({ error: "Delivery already confirmed", alreadyProcessed: true }); return;
  }

  if (delivery.status !== "seller_arrived") {
    res.status(400).json({
      error: "Ou dwe klike 'Mwen rive' anvan ou ka konfime livrezon an.",
      currentStatus: delivery.status,
    }); return;
  }

  const pinGate = evaluatePinGate({
    attemptCount: delivery.pinAttemptCount,
    lockedUntil: delivery.pinLockedUntil,
    expiresAt: delivery.verificationCodeExpiresAt,
    codeVerifiedAt: delivery.codeVerifiedAt,
  });
  if (!pinGate.ok) {
    res.status(pinGate.status).json({ error: pinGate.error, retryAfterMs: pinGate.retryAfterMs });
    return;
  }

  if (delivery.verificationCode !== String(code)) {
    const failed = nextFailedPinState(delivery.pinAttemptCount);
    await db.update(deliveriesTable).set({
      pinAttemptCount: failed.pinAttemptCount,
      pinLockedUntil: failed.pinLockedUntil,
      updatedAt: new Date(),
    }).where(and(
      eq(deliveriesTable.id, deliveryId),
      eq(deliveriesTable.status, "seller_arrived"),
      isNull(deliveriesTable.codeVerifiedAt),
    ));
    const remaining = Math.max(0, resolvePinMaxAttempts() - failed.pinAttemptCount);
    res.status(400).json({
      error: remaining > 0 ? "Invalid code" : "Too many failed attempts. Try again later.",
      attemptsRemaining: remaining,
    });
    return;
  }

  if(!delivery.transactionId){res.status(409).json({error:"Missing purchase"});return}
  const purchaseId=delivery.transactionId;
  const now = new Date();
  const due=dueForCountry(now,delivery.country);

  // Idempotency guard: WHERE sellerPaymentReleased=false prevents concurrent calls
  // from double-crediting the seller if two requests race (e.g. network retry).
  const [marked] = await db.transaction(async (tx) => {
    const [order]=await tx.select().from(transactionsTable).where(eq(transactionsTable.id,purchaseId)).for("update");
    if(!order||order.type!=="purchase"||order.userId!==delivery.buyerId||order.sellerUserId!==userId||
       order.paymentStatus!=="completed"||order.escrowReleased||!["shipped","ready_to_ship"].includes(order.orderStatus??""))return [];
    const rows = await tx.update(deliveriesTable).set({
      codeVerifiedAt: now,
      status: "delivered",
      deliveredAt: now,
      paymentHeldUntil: due,
      sellerPaymentReleased: false,
      sellerPaymentReleasedAt: null,
      verificationCode: null,
      pinAttemptCount: 0,
      pinLockedUntil: null,
      updatedAt: now,
    }).where(and(
      eq(deliveriesTable.id, deliveryId),
      eq(deliveriesTable.sellerId, userId),
      eq(deliveriesTable.driverUserId, userId),
      eq(deliveriesTable.status, "seller_arrived"),
      eq(deliveriesTable.verificationCode, String(code)),
      eq(deliveriesTable.sellerPaymentReleased, false),
    )).returning({ id: deliveriesTable.id });
    if(rows.length){
      const address=[order.shippingStreet,order.shippingCity,order.shippingRegion,order.shippingZip,order.shippingCountry].filter(Boolean).join(", ");
      await tx.execute(sql`insert into market_handoffs(order_id,buyer_id,seller_id,country,address_key,address,stage,place,delivered_at,release_at)
        values(${purchaseId},${order.userId},${userId},${delivery.country},'',${address},'delivered','hand',${now},${due})`);
      await tx.update(transactionsTable).set({orderStatus:"delivered",deliveredAt:now,autoReleaseAt:due}).where(eq(transactionsTable.id,purchaseId));
      await syncAutoPartsDelivery(tx, delivery, "delivered");
    }
    return rows;
  });

  if (!marked) {
    res.status(409).json({error:"Order is no longer available for confirmation."});
    return;
  }

  // Release only the actual buyer hold, if present.
  const holdAmt = delivery.holdReleased ? 0 : (delivery.holdAmountUsd ?? 0);
  if (holdAmt > 0 && delivery.buyerId) {
    const [buyerWallet] = await db.select({ id: promoWalletTable.id }).from(promoWalletTable).where(eq(promoWalletTable.userId, delivery.buyerId)).limit(1);
    if (buyerWallet) {
      await db.update(promoWalletTable).set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${holdAmt}`, updatedAt: now }).where(eq(promoWalletTable.userId, delivery.buyerId));
    } else {
      await db.insert(promoWalletTable).values({ userId: delivery.buyerId, balanceUsd: holdAmt });
    }
    await db.insert(walletTransactionsTable).values({
      userId: delivery.buyerId,
      type: "delivery_hold_release",
      amountUsd: holdAmt,
      paymentRef: `delivery-hold-${deliveryId}`,
      status: "completed",
      note: `Depo livrezon retounen — #FL-${deliveryId}`,
    }).onConflictDoNothing();
    await db.update(deliveriesTable).set({ holdReleased: true, holdReleasedAt: now, updatedAt: now }).where(eq(deliveriesTable.id, deliveryId));
  }

  // 4. Notify buyer — delivered
  await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.buyerId,
      userId: delivery.buyerId,
    type: "delivery_completed",
    isRead: false,
    message: `✅ Livrezon #FL-${deliveryId} konfime! Machann nan ban ou kòmand lan avèk siksè.`,
    }, req.log);

  emitDeliveryStatus(deliveryId, { status: "delivered" });
  await pushBoth(delivery.buyerId, "Flexa Market ✅", `Livrezon #FL-${deliveryId} konfime!`, { deliveryId, type: "delivered" });

  res.json({ success: true, deliveryFeeEarned: 0, releaseAt:due });
});

// PATCH /api/delivery/:id/status — driver updates status
router.patch("/delivery/:id/status", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  const { status } = req.body;

  if (typeof status !== "string" || !status) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }

  // ── Server-side state-machine guard ───────────────────────────────────────
  // Reject any transition that skips a step, moves backward, or is not a legal
  // driver advance. Terminal/owned states (delivered, cancelled, buyer_absent)
  // are never reachable here — they each have their own dedicated endpoint.
  if (!canDriverAdvance(delivery.status, status)) {
    res.status(409).json({
      error: "Tranzisyon sa pa pèmèt. Ou dwe swiv etap yo youn apre lòt.",
      currentStatus: delivery.status,
      attempted: status,
      allowedNext: DRIVER_STATUS_TRANSITIONS[delivery.status] ?? [],
    });
    return;
  }

  const now = new Date();
  const updates: Partial<typeof deliveriesTable.$inferInsert> = {
    status,
    updatedAt: now,
  };

  if (status === "picked_up") updates.pickedUpAt = now;
  if (status === "arrived") (updates as any).arrivedAt = now;
  // Note: "delivered" status is intentionally excluded from validStatuses above.
  // Delivery confirmation is handled exclusively via POST /delivery/:id/verify-code
  // which requires the driver to be in "arrived" status and enter the buyer's code.

  // Atomic compare-and-set: only advance if the row is still in the exact state
  // we validated and still owned by this driver. Prevents a race with a
  // concurrent cancel/admin/verify-code action from being silently overwritten.
  const [updated] = await db
    .update(deliveriesTable)
    .set(updates)
    .where(and(
      eq(deliveriesTable.id, deliveryId),
      eq(deliveriesTable.status, delivery.status),
      eq(deliveriesTable.driverUserId, userId),
    ))
    .returning();

  if (!updated) {
    res.status(409).json({
      error: "Eta livrezon an chanje. Tanpri rafrechi paj la.",
      currentStatus: delivery.status,
    });
    return;
  }

  // Audit log of every legal transition (status, actor, from → to, timestamp)
  req.log.info(
    { deliveryId, driverUserId: userId, from: delivery.status, to: status },
    "Delivery status transition",
  );

  // Notify buyer/seller of status change
  // Note: the secret verification code is sent when driver ACCEPTS (see accept route),
  // not on pickup. On pickup we just notify that the driver is en route.
  for (const uid of [delivery.buyerId, delivery.sellerId]) {
    const isBuyer = uid === delivery.buyerId;
    const msg = (status === "picked_up" && isBuyer)
      ? `Chofe a pran kòmand ou epi li sou wout ba ou. Ba li kòd ou a lè li rive.`
      : undefined;
    await safeNotify({
      userId: uid,
      type: `delivery_${status}`,
      isRead: false,
      actorId: userId,
      referenceId: deliveryId,
      ...(msg ? { message: msg } : {}),
    }, req.log);
  }

  // Real-time push for every transition so the buyer/seller tracking screen
  // stays in sync (no code reveal here — code was already shared on accept).
  emitDeliveryStatus(deliveryId, { status });

  // Mobile/web push + email for each transition (best-effort, no code in payload).
  const buyerPushMsg: Record<string, string> = {
    arrived_pickup: "Chofè a rive kote machann lan pou ranmase kòmand ou.",
    picked_up:      "Chofè a pran kòmand ou epi l ap prepare pou livre l.",
    on_the_way:     "Chofè a sou wout pou l ba ou kòmand ou — pare kòd sekrè ou!",
    arrived:        "Chofè a rive! Ba li kòd sekrè ou pou konfime livrezon an.",
  };
  const emailStatusMeta: Record<string, { emoji: string; label: string; detail: string }> = {
    arrived_pickup: { emoji: "📍", label: "Chofè Rive Kote Machann", detail: "Chofè a rive kote machann lan epi l ap ranmase kòmand ou kounye a." },
    picked_up:      { emoji: "📦", label: "Kolis Ranmase!", detail: "Chofè a ranmase kòmand ou. Li sou wout ba ou — prepare kòd sekrè ou pou konfime livrezon an." },
    on_the_way:     { emoji: "🏍️", label: "Chofè Sou Wout!", detail: "Chofè a sou wout dirèk ba ou. Prepare kòd sekrè ou pou lè li rive." },
    arrived:        { emoji: "🚨", label: "Chofè Rive Kote Ou!", detail: "Chofè a rive devan pòt ou! Ba li kòd sekrè ou pou konfime livrezon an. Pa fè l tann twò lontan." },
  };
  if (buyerPushMsg[status]) {
    await pushBoth(
      delivery.buyerId,
      "Flexa Market 🏍️",
      buyerPushMsg[status],
      { deliveryId, status, type: `delivery_${status}` },
    );
  }
  // Email buyer at key milestones (non-blocking)
  if (emailStatusMeta[status]) {
    db.select({ email: usersTable.email, name: usersTable.name })
      .from(usersTable).where(eq(usersTable.id, delivery.buyerId)).limit(1)
      .then(([buyer]) => {
        if (!buyer?.email) return;
        const tn = (delivery as any).trackingNumber ?? `#${deliveryId}`;
        const emailOpts = deliveryStatusEmail({
          buyerName: buyer.name ?? "Kliyan",
          trackingNumber: tn,
          trackingUrl: `https://flexamarket.com/track/${tn}`,
          statusEmoji: emailStatusMeta[status].emoji,
          statusLabel: emailStatusMeta[status].label,
          detail:      emailStatusMeta[status].detail,
        });
        sendEmail({ to: buyer.email, ...emailOpts }).catch(() => {});
      }).catch(() => {});
  }

  res.json({ delivery: updated });
});

// POST /api/delivery/:id/verify-code — driver confirms delivery with buyer code
// Triggers IMMEDIATE: escrow release to seller + driver FM wallet credit
router.post("/delivery/:id/verify-code", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  const { code } = req.body;

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }

  // Idempotency guard — prevent double-payment if driver submits code twice
  if (delivery.status === "delivered" || delivery.codeVerifiedAt !== null) {
    res.status(409).json({ error: "Delivery already confirmed", alreadyProcessed: true });
    return;
  }

  // Security guard — driver must have physically arrived before confirming delivery
  // Prevents early/remote confirmation without being at the buyer's location
  if (delivery.status !== "arrived") {
    res.status(400).json({
      error: "Ou dwe mark 'Mwen rive' anvan ou ka konfime livrezon an. Asire ou ke ou nan adrès achtè a.",
      currentStatus: delivery.status,
    });
    return;
  }

  const pinGate = evaluatePinGate({
    attemptCount: delivery.pinAttemptCount,
    lockedUntil: delivery.pinLockedUntil,
    expiresAt: delivery.verificationCodeExpiresAt,
    codeVerifiedAt: delivery.codeVerifiedAt,
  });
  if (!pinGate.ok) {
    res.status(pinGate.status).json({ error: pinGate.error, retryAfterMs: pinGate.retryAfterMs });
    return;
  }

  if (delivery.verificationCode !== String(code)) {
    const failed = nextFailedPinState(delivery.pinAttemptCount);
    await db.update(deliveriesTable).set({
      pinAttemptCount: failed.pinAttemptCount,
      pinLockedUntil: failed.pinLockedUntil,
      updatedAt: new Date(),
    }).where(and(
      eq(deliveriesTable.id, deliveryId),
      eq(deliveriesTable.status, "arrived"),
      isNull(deliveriesTable.codeVerifiedAt),
    ));
    const remaining = Math.max(0, resolvePinMaxAttempts() - failed.pinAttemptCount);
    res.status(400).json({
      error: remaining > 0 ? "Invalid code" : "Too many failed attempts. Try again later.",
      attemptsRemaining: remaining,
    });
    return;
  }

  const now = new Date();

  // Atomic PIN consumption — conditional update prevents double settlement races.
  const [marked] = await db.transaction(async (tx) => {
    const rows = await tx
      .update(deliveriesTable)
      .set({
        codeVerifiedAt: now,
        status: "delivered",
        deliveredAt: now,
        paymentHeldUntil: delivery.transactionId ? dueForCountry(now, delivery.country) : now,
        sellerPaymentReleased: !delivery.transactionId,
        sellerPaymentReleasedAt: delivery.transactionId ? null : now,
        verificationCode: null,
        pinAttemptCount: 0,
        pinLockedUntil: null,
        updatedAt: now,
      })
      .where(and(
        eq(deliveriesTable.id, deliveryId),
        eq(deliveriesTable.driverUserId, userId),
        eq(deliveriesTable.status, "arrived"),
        eq(deliveriesTable.verificationCode, String(code)),
        isNull(deliveriesTable.codeVerifiedAt),
        eq(deliveriesTable.sellerPaymentReleased, false),
      ))
      .returning({
        id: deliveriesTable.id,
        trackingNumber: deliveriesTable.trackingNumber,
        deliveryCity: deliveriesTable.deliveryCity,
      });
    if (rows.length) await syncAutoPartsDelivery(tx, delivery, "delivered");
    return rows;
  });

  if (!marked) {
    res.status(409).json({ error: "Delivery already confirmed", alreadyProcessed: true });
    return;
  }
  const updated = marked;

  // ── 1. Release escrow to seller immediately ────────────────────────────────
  if (delivery.transactionId) {
    await releaseEscrow(delivery.transactionId, "buyer").catch((err: unknown) => {
      req.log.error({ err, deliveryId, transactionId: delivery.transactionId }, "Escrow release failed on delivery confirm");
    });
  }

  // ── 2. Credit driver FM wallet immediately (80% fee + 100% tip) ────────────
  // Split: 80% of delivery fee → driver, 20% → platform.
  const baseFeeEarnings =
    delivery.driverEarnings ??
    (delivery.feeUsd != null ? Math.round(delivery.feeUsd * 0.80 * 100) / 100 : 0);
  const tipEarnings = delivery.tipUsd != null && delivery.tipUsd > 0 ? delivery.tipUsd : 0;
  const driverEarningsUsd = Math.round((baseFeeEarnings + tipEarnings) * 100) / 100;

  if (driverEarningsUsd > 0) {
    // Upsert into promoWallet (FM wallet)
    const [existing] = await db
      .select({ id: promoWalletTable.id })
      .from(promoWalletTable)
      .where(eq(promoWalletTable.userId, userId))
      .limit(1);

    if (existing) {
      await db
        .update(promoWalletTable)
        .set({
          balanceUsd: sql`${promoWalletTable.balanceUsd} + ${driverEarningsUsd}`,
          updatedAt: now,
        })
        .where(eq(promoWalletTable.userId, userId));
    } else {
      await db
        .insert(promoWalletTable)
        .values({ userId, balanceUsd: driverEarningsUsd });
    }

    const tipNote = tipEarnings > 0 ? ` + $${tipEarnings.toFixed(2)} tip` : "";
    // Wallet audit log for driver
    await db.insert(walletTransactionsTable).values({
      userId,
      type: "delivery_earnings",
      amountUsd: driverEarningsUsd,
      paymentRef: `delivery-${deliveryId}`,
      status: "completed",
      note: `Chauffè peman — livrezon #FL-${deliveryId}${tipNote}`,
    }).catch(() => {});

    // Update driver lifetime stats atomically
    await db
      .update(driversTable)
      .set({
        deliveryCount: sql`${driversTable.deliveryCount} + 1`,
        earningsTotal: sql`${driversTable.earningsTotal} + ${driverEarningsUsd}`,
      })
      .where(eq(driversTable.userId, userId))
      .catch(() => {});

    // Notify driver of wallet credit with exact amount
    await safeNotify({
      referenceId: deliveryId,
      actorId: req.userId!,
      userId,
      type: "delivery_paid",
      isRead: false,
      message: `💰 $${driverEarningsUsd.toFixed(2)} kredite nan kont FM ou imedyatman — livrezon #FL-${deliveryId} konfime!`,
    }, req.log);

    // SMS driver with earnings amount
    const [driverUser] = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (driverUser?.phone) {
      await sendSms(driverUser.phone, `FLEXA MARKET — $${driverEarningsUsd.toFixed(2)} kredite nan kont FM ou! Livrezon #FL-${deliveryId} konfime avèk siksè.`).catch(() => {});
    }

    // Push driver of wallet credit
    await pushBoth(
      userId,
      "Flexa Market 💰",
      `$${driverEarningsUsd.toFixed(2)} kredite nan kont FM ou — livrezon #FL-${deliveryId} konfime!`,
      { deliveryId, type: "delivery_paid" },
    );
  } else {
    // No earnings to credit but still increment delivery count
    await db
      .update(driversTable)
      .set({ deliveryCount: sql`${driversTable.deliveryCount} + 1` })
      .where(eq(driversTable.userId, userId))
      .catch(() => {});
  }

  // ── 3. Release $10 hold back to buyer FM wallet ────────────────────────────
  const holdAmt = delivery.holdAmountUsd ?? 10;
  if (holdAmt > 0 && delivery.buyerId) {
    const [buyerWallet] = await db
      .select({ id: promoWalletTable.id })
      .from(promoWalletTable)
      .where(eq(promoWalletTable.userId, delivery.buyerId))
      .limit(1);

    if (buyerWallet) {
      await db
        .update(promoWalletTable)
        .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${holdAmt}`, updatedAt: now })
        .where(eq(promoWalletTable.userId, delivery.buyerId));
    } else {
      await db.insert(promoWalletTable).values({ userId: delivery.buyerId, balanceUsd: holdAmt });
    }
    await db.insert(walletTransactionsTable).values({
      userId: delivery.buyerId,
      type: "delivery_hold_release",
      amountUsd: holdAmt,
      paymentRef: `delivery-hold-${deliveryId}`,
      status: "completed",
      note: `Depo livrezon retounen — livrezon #FL-${deliveryId}`,
    }).catch(() => {});
    await db
      .update(deliveriesTable)
      .set({ holdReleased: true, holdReleasedAt: now, updatedAt: now })
      .where(eq(deliveriesTable.id, deliveryId));
  }

  // ── 4. Notify seller with exact earnings amount + SMS ──────────────────────
  if (delivery.sellerId) {
    // Get seller earnings from linked transaction
    let sellerEarningsAmt: number | null = null;
    if (delivery.transactionId) {
      const [tx] = await db.select({ sellerEarnings: transactionsTable.sellerEarnings, amount: transactionsTable.amount })
        .from(transactionsTable).where(eq(transactionsTable.id, delivery.transactionId)).limit(1);
      sellerEarningsAmt = tx ? Number(tx.sellerEarnings ?? tx.amount) : null;
    }

    const sellerMsg = sellerEarningsAmt != null
      ? `💰 $${sellerEarningsAmt.toFixed(2)} kredite nan kont FM ou imedyatman — livrezon #FL-${deliveryId} livré avèk siksè!`
      : `✅ Livrezon #FL-${deliveryId} livré avèk siksè! Kòb ou kredite nan kont FM ou.`;

    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.sellerId,
      userId: delivery.sellerId,
      type: "delivery_delivered",
      isRead: false,
      message: sellerMsg,
    }, req.log);

    // SMS seller
    const [sellerUser] = await db.select({ phone: usersTable.phone }).from(usersTable).where(eq(usersTable.id, delivery.sellerId)).limit(1);
    if (sellerUser?.phone) {
      await sendSms(sellerUser.phone, `FLEXA MARKET — ${sellerMsg}`).catch(() => {});
    }
  }

  // Notify buyer of successful delivery
  if (delivery.buyerId) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.buyerId,
      userId: delivery.buyerId,
      type: "delivery_delivered",
      isRead: false,
      message: `✅ Livrezon #FL-${deliveryId} konfime! Chofè a livré kòmand ou avèk siksè.`,
    }, req.log);
    await pushBoth(
      delivery.buyerId,
      "Flexa Market ✅",
      "Kòmand ou livre avèk siksè! Mèsi dèske ou itilize Flexa Market.",
      { deliveryId, type: "delivery_delivered" },
    );

    // Email both buyer and seller on delivery completion (non-blocking)
    const tn = (updated as any).trackingNumber ?? `#${deliveryId}`;
    Promise.all([
      db.select({ email: usersTable.email, name: usersTable.name })
        .from(usersTable).where(eq(usersTable.id, delivery.buyerId)).limit(1),
      db.select({ email: usersTable.email, name: usersTable.name })
        .from(usersTable).where(eq(usersTable.id, delivery.sellerId)).limit(1),
    ]).then(([[buyer], [seller]]) => {
      const delivCity = (updated as any).deliveryCity ?? (delivery as any).deliveryCity ?? "";
      if (buyer?.email) {
        sendEmail({ to: buyer.email, ...deliveryCompletedEmail({
          recipientName: buyer.name ?? "Kliyan",
          trackingNumber: tn,
          isSeller: false,
          deliveryCity: delivCity,
        }) }).catch(() => {});
      }
      if (seller?.email) {
        sendEmail({ to: seller.email, ...deliveryCompletedEmail({
          recipientName: seller.name ?? "Machann",
          trackingNumber: tn,
          isSeller: true,
          amountUsd: driverEarningsUsd ?? undefined,
          deliveryCity: delivCity,
        }) }).catch(() => {});
      }
    }).catch(() => {});
  }

  res.json({ success: true, driverEarnings: driverEarningsUsd });
});

// POST /api/delivery/:id/report-buyer-absent — driver reports buyer is not available at delivery address
// Flow:
//   1. Driver arrives (status must be "arrived" or "on_the_way")
//   2. Buyer has BUYER_ABSENT_GRACE_HOURS to reschedule via /reschedule
//   3. After deadline: auto-release job refunds buyer, credits driver, marks listing available
router.post("/delivery/:id/report-buyer-absent", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const allowed = ["arrived", "on_the_way"];
  if (!allowed.includes(delivery.status)) {
    res.status(400).json({ error: `Sèlman posib lè status = arrived oswa on_the_way. Aktyèl: ${delivery.status}` });
    return;
  }

  // Driver must wait 20 minutes at buyer's location before reporting absent
  const ARRIVED_WAIT_MINUTES = 20;
  const arrivedAt = (delivery as any).arrivedAt ? new Date((delivery as any).arrivedAt) : null;
  if (arrivedAt) {
    const waitUntil = new Date(arrivedAt.getTime() + ARRIVED_WAIT_MINUTES * 60 * 1000);
    const nowCheck = new Date();
    if (nowCheck < waitUntil) {
      const remainMin = Math.ceil((waitUntil.getTime() - nowCheck.getTime()) / 60000);
      res.status(429).json({
        error: `Ou dwe tann ${remainMin} minit ankò apre ou rive avan ou ka rapòte kliyan absan.`,
        waitUntil: waitUntil.toISOString(),
      });
      return;
    }
  }

  const BUYER_ABSENT_GRACE_HOURS = 2;
  const now = new Date();
  const deadline = new Date(now.getTime() + BUYER_ABSENT_GRACE_HOURS * 3600 * 1000);

  await db.update(deliveriesTable)
    .set({
      status: "buyer_absent",
      buyerAbsentAt: now,
      buyerRescheduleDeadline: deadline,
      updatedAt: now,
    } as any)
    .where(eq(deliveriesTable.id, deliveryId));

  // Notify buyer — with deadline info
  if (delivery.buyerId) {
    const deadlineStr = deadline.toLocaleTimeString("fr-HT", { hour: "2-digit", minute: "2-digit" });
    await safeNotify({
      referenceId: deliveryId,
      actorId: userId,
      userId: delivery.buyerId,
      type: "delivery_buyer_absent",
      isRead: false,
      message: `⚠️ Chofè a rive men ou pa la. Ou gen jiska ${deadlineStr} (${BUYER_ABSENT_GRACE_HOURS}h) pou reskède livrezon an. Sinon kòmand retounen bay machann epi ou ap resevwa ranbousman pou pwodwi a.`,
    }, req.log);

    const [buyer] = await db.select({ phone: usersTable.phone })
      .from(usersTable).where(eq(usersTable.id, delivery.buyerId)).limit(1);
    if (buyer?.phone) {
      await sendSms(
        buyer.phone,
        `FLEXA MARKET — Chofè a rive men ou pa disponib. Ou gen ${BUYER_ABSENT_GRACE_HOURS}h pou reskède. Konekte sou app la pou reskède livrezon an. Sinon kòmand retounen bay machann.`,
      ).catch(() => {});
    }
  }

  // Notify seller — informational
  if (delivery.sellerId) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.buyerId,
      userId: delivery.sellerId,
      type: "delivery_buyer_absent",
      isRead: false,
      message: `ℹ️ Achtè a pa t disponib pou resevwa kòmand li. N ap tann reskèd pandan ${BUYER_ABSENT_GRACE_HOURS}h. Si li pa reskède, kòmand retounen ba ou.`,
    }, req.log);
  }

  req.log.info({ deliveryId, driverUserId: userId, deadline }, "Buyer absent at delivery — grace period started");
  res.json({ ok: true, deadlineIso: deadline.toISOString(), graceHours: BUYER_ABSENT_GRACE_HOURS });
});

// POST /api/delivery/:id/reschedule — buyer reschedules when driver marked them absent
// Rules:
//   • Only the buyer can call this
//   • Status must be "buyer_absent"
//   • Must be before buyer_reschedule_deadline
//   • Max 1 reschedule (reschedule_count < 1)
//   • Reverts status to "driver_assigned" with a NEW verification code
router.post("/delivery/:id/reschedule", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.buyerId !== userId) { res.status(403).json({ error: "Sèlman achtè a ka reskède" }); return; }
  if (delivery.status !== "buyer_absent") {
    res.status(400).json({ error: "Livrezon sa pa nan etap buyer_absent" }); return;
  }

  const deadline = delivery.buyerRescheduleDeadline ? new Date(delivery.buyerRescheduleDeadline) : null;
  if (deadline && new Date() > deadline) {
    res.status(410).json({ error: "Delè reskèd pase. Kòmand ap retounen bay machann otomatikman." }); return;
  }

  const rescheduleCount = (delivery.rescheduleCount as number | null) ?? 0;
  if (rescheduleCount >= 1) {
    res.status(409).json({ error: "Ou deja itilize yon reskèd pou livrezon sa." }); return;
  }

  // Rotate buyer PIN with crypto RNG. NEVER send the new PIN to the driver.
  const newCode = genCode();
  const now = new Date();
  const pinSecurity = freshPinSecurityFields(now);

  await db.update(deliveriesTable)
    .set({
      status: "driver_assigned",
      verificationCode: newCode,
      ...pinSecurity,
      buyerAbsentAt: null,
      buyerRescheduleDeadline: null,
      rescheduleCount: rescheduleCount + 1,
      updatedAt: now,
    })
    .where(eq(deliveriesTable.id, deliveryId));

  // Notify driver of reschedule ONLY — never include the buyer PIN.
  if (delivery.driverUserId) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: userId,
      userId: delivery.driverUserId,
      type: "delivery_rescheduled",
      isRead: false,
      message: "✅ Achtè a reskède! Retounen ba li kòmand lan. Mande achtè a kòd sekrè li lè ou rive.",
    }, req.log);

    const [driver] = await db.select({ phone: usersTable.phone })
      .from(usersTable).where(eq(usersTable.id, delivery.driverUserId)).limit(1);
    if (driver?.phone) {
      await sendSms(
        driver.phone,
        "FLEXA MARKET — Achtè a reskède! Retounen ba li kòmand lan. Mande kòd sekrè achtè a lè ou rive.",
      ).catch(() => {});
    }

    await pushBoth(
      delivery.driverUserId,
      "Flexa Market",
      "Achtè a reskède livrezon an. Retounen ba li kòmand lan.",
      { deliveryId, type: "delivery_rescheduled" },
    );
  }

  // Buyer-only channels receive the rotated PIN.
  const [buyer] = await db.select({ phone: usersTable.phone })
    .from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (buyer?.phone) {
    await sendSms(
      buyer.phone,
      `FLEXA MARKET — Reskèd konfime! Chofè a ap retounen ba ou. Nouvo kòd sekrè ou: ${newCode}. Ba li sèlman lè li rive.`,
    ).catch(() => {});
  }

  // Haiti domestic: fan-out the rotated PIN (same code string — never a second parallel PIN)
  if (isDomesticHaitiPinDelivery({
    shipToCountry: delivery.country,
    listingCountry: delivery.country,
    deliveryMethod: delivery.deliveryMethod,
    deliveryType: "delivery",
  })) {
    await notifyBuyerHaitiDeliveryPin({
      buyerId: userId,
      code: newCode,
      deliveryId,
      orderRef: delivery.transactionId ? `#FM-${String(delivery.transactionId).padStart(6, "0")}` : delivery.trackingNumber,
      deliveryCity: delivery.deliveryCity,
      trackingNumber: delivery.trackingNumber,
      trackingUrl: `https://flexamarket.com/delivery/tracking/${deliveryId}`,
      policy: {
        shipToCountry: delivery.country,
        listingCountry: delivery.country,
        deliveryMethod: delivery.deliveryMethod,
        deliveryType: "delivery",
      },
    }).catch(() => {});
  }

  req.log.info({ deliveryId, buyerId: userId }, "Delivery rescheduled by buyer");
  res.json({ ok: true, message: "Reskèd konfime. Chofè a ap retounen ba ou." });
});

// POST /api/delivery/:id/driver-return — driver manually initiates return after 20-min cooldown
// Rules:
//   • Status must be buyer_absent
//   • Must wait 20 minutes after buyerAbsentAt (give buyer a chance to arrive)
//   • Credits driver 2× earnings (original trip + return trip)
//   • Refunds buyer: max(0, tx.amount − feeUsd) — deducts return delivery fee from escrow
//   • Seller is notified that buyer must pay re-delivery fee via FM transfer to get item back
router.post("/delivery/:id/driver-return", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (delivery.status !== "buyer_absent") {
    res.status(400).json({ error: "Retou sèlman posib si status = buyer_absent." }); return;
  }

  const RETURN_COOLDOWN_MINUTES = 20;
  const absentAt = delivery.buyerAbsentAt ? new Date(delivery.buyerAbsentAt) : null;
  if (!absentAt) { res.status(400).json({ error: "buyerAbsentAt pa defini." }); return; }

  const returnAllowedAt = new Date(absentAt.getTime() + RETURN_COOLDOWN_MINUTES * 60 * 1000);
  const now = new Date();
  if (now < returnAllowedAt) {
    const remainMin = Math.ceil((returnAllowedAt.getTime() - now.getTime()) / 60000);
    res.status(429).json({
      error: `Tann ${remainMin} minit ankò avan ou ka fè retou a.`,
      returnAllowedAt: returnAllowedAt.toISOString(),
    });
    return;
  }

  // Generate a 6-digit return confirmation code for the seller (crypto-secure).
  // Separate from the buyer delivery PIN.
  const sellerReturnCode = genCode();
  const returnSecurity = freshReturnCodeSecurityFields();

  // Change status to "returning" — money not processed yet
  await db.update(deliveriesTable)
    .set({
      status: "returning",
      returnCode: sellerReturnCode,
      ...returnSecurity,
      updatedAt: now,
    })
    .where(eq(deliveriesTable.id, deliveryId));

  // Notify seller: they need to give the driver this code when he arrives
  if (delivery.sellerId) {
    const [seller] = await db
      .select({ phone: usersTable.phone })
      .from(usersTable)
      .where(eq(usersTable.id, delivery.sellerId))
      .limit(1);

    await safeNotify({
      referenceId: deliveryId,
      actorId: userId,
      userId: delivery.sellerId,
      type: "delivery_returned",
      isRead: false,
      message: `📦 Chofè a ap retounen atik ou a — achtè a pa t prezan. Kòd konfirmasyon retou ou: ${sellerReturnCode}. Bay chofè a kòd sa SÈLMAN lè li rive kay ou. Pa pataje li avèk okenn lòt moun.`,
    }, req.log);

    if (seller?.phone) {
      await sendSms(
        seller.phone,
        `FLEXA MARKET — Chofè a ap retounen atik ou a. Kòd retou: ${sellerReturnCode}. Bay chofè a kòd sa lè li rive. Pa pataje li.`,
      ).catch(() => {});
    }
  }

  // Notify buyer: driver is heading back with the item
  if (delivery.buyerId) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.buyerId,
      userId: delivery.buyerId,
      type: "delivery_returned",
      isRead: false,
      message: `📦 Chofè a ap retounen kòmand lan bay machann. Lè retou a konfime, ou ap resevwa ranbousman ou otomatikman.`,
    }, req.log);
  }

  req.log.info({ deliveryId, driverUserId: userId, sellerReturnCode }, "Driver initiated return (buyer absent) — awaiting seller return code confirmation");
  res.json({ ok: true, status: "returning" });
});

// POST /api/delivery/:id/confirm-buyer-return — driver enters seller's return code to complete buyer-absent return
// Seller gives driver the code when driver arrives back at seller's address
router.post("/delivery/:id/confirm-buyer-return", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const { code } = req.body;
  if (!code) { res.status(400).json({ error: "Kòd retou obligatwa." }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (delivery.status !== "returning") {
    res.status(400).json({ error: "Konfirmasyon retou sèlman posib si status = returning." }); return;
  }

  const returnGate = evaluatePinGate({
    attemptCount: delivery.returnCodeAttemptCount,
    lockedUntil: delivery.returnCodeLockedUntil,
    expiresAt: null,
    codeVerifiedAt: delivery.returnConfirmedAt,
  });
  if (!returnGate.ok) {
    res.status(returnGate.status).json({ error: returnGate.error, retryAfterMs: returnGate.retryAfterMs });
    return;
  }

  if (delivery.returnCode !== String(code)) {
    const failed = nextFailedPinState(delivery.returnCodeAttemptCount);
    await db.update(deliveriesTable).set({
      returnCodeAttemptCount: failed.pinAttemptCount,
      returnCodeLockedUntil: failed.pinLockedUntil,
      updatedAt: new Date(),
    }).where(eq(deliveriesTable.id, deliveryId));
    const remaining = Math.max(0, resolvePinMaxAttempts() - failed.pinAttemptCount);
    res.status(400).json({
      error: remaining > 0
        ? "Kòd retou pa kòrèk. Mande machann nan pou bay kòd la ankò."
        : "Twòp tantativ echwe. Eseye ankò pita.",
      attemptsRemaining: remaining,
    });
    return;
  }

  const now = new Date();
  const driverFeePerTrip = delivery.driverEarnings ??
    (delivery.feeUsd != null ? Math.round(delivery.feeUsd * 0.80 * 100) / 100 : 0);
  const driverTotal = Math.round(driverFeePerTrip * 2 * 100) / 100;
  const feeUsd = delivery.feeUsd ?? (driverFeePerTrip > 0 ? Math.round(driverFeePerTrip / 0.80 * 100) / 100 : 0);

  // Atomic return confirmation — prevent duplicate refunds / driver credits
  const [markedBuyerReturn] = await db.transaction(async (tx) => {
    const rows = await tx.update(deliveriesTable)
      .set({
        status: "returned",
        returnConfirmedAt: now,
        returnCode: null,
        returnCodeAttemptCount: 0,
        returnCodeLockedUntil: null,
        updatedAt: now,
      })
      .where(and(
        eq(deliveriesTable.id, deliveryId),
        eq(deliveriesTable.status, "returning"),
        eq(deliveriesTable.driverUserId, userId),
        eq(deliveriesTable.returnCode, String(code)),
        isNull(deliveriesTable.returnConfirmedAt),
      ))
      .returning({ id: deliveriesTable.id });
    if (rows.length) await syncAutoPartsDelivery(tx, delivery, "returned");
    return rows;
  });

  if (!markedBuyerReturn) {
    res.status(409).json({ error: "Return already confirmed", alreadyProcessed: true });
    return;
  }

  // Restore listing to available
  if (delivery.listingId) {
    await db.update(listingsTable)
      .set({ status: "available" } as any)
      .where(eq(listingsTable.id, delivery.listingId));
  }

  // Process escrow: partial refund to buyer
  let refundAmt = 0;
  if (delivery.transactionId) {
    const [tx] = await db.select({
      amount: transactionsTable.amount,
      userId: transactionsTable.userId,
      escrowReleased: transactionsTable.escrowReleased,
    }).from(transactionsTable).where(eq(transactionsTable.id, delivery.transactionId)).limit(1);

    if (tx && !tx.escrowReleased) {
      refundAmt = Math.max(0, Math.round((tx.amount - feeUsd) * 100) / 100);
      const buyerId = tx.userId;

      await db.update(transactionsTable)
        .set({ escrowReleased: true, escrowReleasedAt: now, orderStatus: "return_refunded" } as any)
        .where(eq(transactionsTable.id, delivery.transactionId));

      if (refundAmt > 0) {
        const [bw] = await db.select({ id: promoWalletTable.id })
          .from(promoWalletTable).where(eq(promoWalletTable.userId, buyerId)).limit(1);
        if (bw) {
          await db.update(promoWalletTable)
            .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundAmt}`, updatedAt: now })
            .where(eq(promoWalletTable.userId, buyerId));
        } else {
          await db.insert(promoWalletTable).values({ userId: buyerId, balanceUsd: refundAmt });
        }
        await db.insert(walletTransactionsTable).values({
          userId: buyerId,
          type: "refund",
          amountUsd: refundAmt,
          paymentRef: `buyer-return-refund-${deliveryId}`,
          note: `Ranbousman retou — achtè absan — #FL-${deliveryId} (pri $${tx.amount.toFixed(2)} − frè retou $${feeUsd.toFixed(2)})`,
        }).catch(() => {});
      }

      await safeNotify({
      referenceId: deliveryId,
      actorId: req.userId!,
      userId: buyerId,
        type: "delivery_returned",
        isRead: false,
        message: `📦 Retou konfime. ${refundAmt > 0
          ? `💰 $${refundAmt.toFixed(2)} ajoute nan wallet ou (pri $${tx.amount.toFixed(2)} − frè retou $${feeUsd.toFixed(2)}).`
          : "Pa gen ranbousman — frè livrezon kouvri tout kòb la."
        } Kontakte machann nan si ou vle ranje nouvo livrezon.`,
    }, req.log);
    }
  }

  // Credit driver 2× earnings
  if (driverTotal > 0) {
    const [dw] = await db.select({ id: promoWalletTable.id })
      .from(promoWalletTable).where(eq(promoWalletTable.userId, userId)).limit(1);
    if (dw) {
      await db.update(promoWalletTable)
        .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${driverTotal}`, updatedAt: now })
        .where(eq(promoWalletTable.userId, userId));
    } else {
      await db.insert(promoWalletTable).values({ userId, balanceUsd: driverTotal });
    }
    await db.insert(walletTransactionsTable).values({
      userId,
      type: "delivery_earnings",
      amountUsd: driverTotal,
      paymentRef: `buyer-return-driver-${deliveryId}`,
      note: `Frè 2× (ale + retou) — achtè absan konfime — #FL-${deliveryId} ($${driverFeePerTrip.toFixed(2)} × 2)`,
    }).catch(() => {});
    await db.update(driversTable)
      .set({ earningsTotal: sql`${driversTable.earningsTotal} + ${driverTotal}`, updatedAt: now } as any)
      .where(eq(driversTable.userId, userId));
    await safeNotify({
      referenceId: deliveryId,
      actorId: req.userId!,
      userId,
      type: "delivery_returned",
      isRead: false,
      message: `✅ Retou konfime pa machann! $${driverTotal.toFixed(2)} ($${driverFeePerTrip.toFixed(2)} ale + $${driverFeePerTrip.toFixed(2)} retou) kredite nan kont ou imedyatman.`,
    }, req.log);
  }

  // Notify seller
  if (delivery.sellerId) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.sellerId,
      userId: delivery.sellerId,
      type: "delivery_returned",
      isRead: false,
      message: `✅ Ou konfime retou kòmand #FL-${deliveryId}. Atik la nan men ou. Si achtè a vle resevwa l, li dwe peye frè nouvo livrezon via transfert FM.`,
    }, req.log);
  }

  req.log.info({ deliveryId, driverUserId: userId, driverTotal, refundAmt }, "Buyer-absent return confirmed by seller code");
  res.json({ ok: true, driverTotal, refundAmt });
});

// POST /api/delivery/:id/seller-closed — driver reports seller unavailable when returning item
// Happens when driver arrives at seller's address but nobody answers (door locked, seller left, etc.)
// Driver keeps item safe until admin coordinates next delivery attempt
router.post("/delivery/:id/seller-closed", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (delivery.status !== "returning") {
    res.status(400).json({ error: "seller-closed sèlman posib si status = returning." }); return;
  }

  const now = new Date();

  await db.update(deliveriesTable)
    .set({ status: "seller_closed", updatedAt: now } as any)
    .where(eq(deliveriesTable.id, deliveryId));

  // Notify all admins in the same country
  const adminUsers = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(
      and(
        eq(usersTable.isAdmin, true),
        delivery.country ? eq(usersTable.country, delivery.country) : sql`true`,
      ),
    )
    .limit(20);

  for (const admin of adminUsers) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: userId,
      userId: admin.id,
      type: "delivery_seller_closed",
      isRead: false,
      message: `🔴 Livrezon #FL-${deliveryId}: chofè a rive kay machann pou retounen atik la men machann nan pa t prezan (pòt fèmen). Chofè a ap kenbe atik la an sekirite. Kontakte machann nan pou ranje nouvo tentativ retou.`,
    }, req.log);
  }

  // Notify seller
  if (delivery.sellerId) {
    const [seller] = await db
      .select({ phone: usersTable.phone })
      .from(usersTable)
      .where(eq(usersTable.id, delivery.sellerId))
      .limit(1);

    await safeNotify({
      referenceId: deliveryId,
      actorId: userId,
      userId: delivery.sellerId,
      type: "delivery_seller_closed",
      isRead: false,
      message: `⚠️ Chofè a rive pou retounen atik ou a men li pa jwenn ou (pòt fèmen). Atik la an sekirite ak chofè a. Admin FlexaMarket ap kontakte ou byento pou ranje retou a.`,
    }, req.log);

    if (seller?.phone) {
      await sendSms(
        seller.phone,
        `FLEXA MARKET — Chofè a pa jwenn ou pou retou #FL-${deliveryId}. Atik la an sekirite. Admin ap kontakte ou byento.`,
      ).catch(() => {});
    }
  }

  req.log.info({ deliveryId, driverUserId: userId }, "Driver reported seller closed during return trip");
  res.json({
    ok: true,
    message: "Mèsi pou efò ou! Kenbe atik la byen pwoteje epi an sekirite. Admin FlexaMarket ap kontakte machann nan pou ranje yon nouvo dat livrezon. Ou ka kontinye aksepte lòt livrezon nòmalman.",
  });
});

// POST /api/delivery/:id/report-failed — driver marks seller as absent at pickup
// Charges buyer double fee, credits driver with $10 hold, generates return code for seller
router.post("/delivery/:id/report-failed", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (delivery.status !== "driver_assigned") {
    res.status(400).json({ error: "Can only report failed pickup when in driver_assigned status" });
    return;
  }

  const now = new Date();
  const returnCode = genCode();
  const returnSecurity = freshReturnCodeSecurityFields();
  const returnFeeUsd = delivery.feeUsd ?? 0;
  const holdAmt = delivery.holdAmountUsd ?? 10;

  // Update delivery: mark failed, generate return code & return fee
  await db
    .update(deliveriesTable)
    .set({
      status: "failed_pickup",
      failedPickupAt: now,
      returnCode,
      ...returnSecurity,
      returnFeeUsd,
      updatedAt: now,
    })
    .where(eq(deliveriesTable.id, deliveryId));

  // Credit driver with $10 hold immediately (compensation for failed trip)
  if (holdAmt > 0) {
    const [driverWallet] = await db
      .select({ id: promoWalletTable.id })
      .from(promoWalletTable)
      .where(eq(promoWalletTable.userId, userId))
      .limit(1);

    if (driverWallet) {
      await db
        .update(promoWalletTable)
        .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${holdAmt}`, updatedAt: now })
        .where(eq(promoWalletTable.userId, userId));
    } else {
      await db.insert(promoWalletTable).values({ userId, balanceUsd: holdAmt });
    }
    await db.insert(walletTransactionsTable).values({
      userId,
      type: "delivery_hold_failed_pickup",
      amountUsd: holdAmt,
      paymentRef: `delivery-hold-failed-${deliveryId}`,
      status: "completed",
      note: `Depo $${holdAmt} — machann pat prezan — livrezon #FL-${deliveryId}`,
    }).catch(() => {});
  }

  // Notify seller with the return code
  if (delivery.sellerId) {
    const [seller] = await db
      .select({ phone: usersTable.phone })
      .from(usersTable)
      .where(eq(usersTable.id, delivery.sellerId))
      .limit(1);

    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.sellerId,
      userId: delivery.sellerId,
      type: "delivery_failed_pickup",
      isRead: false,
      message: `Chofe a rive men ou pa t prezan. Kòd retour ou: ${returnCode}. Bay chofe a kòd sa pou konfime retour a.`,
    }, req.log);

    if (seller?.phone) {
      await sendSms(
        seller.phone,
        `FLEXA MARKET — Chofe a rive men ou pa t prezan. Kòd retour ou: ${returnCode}. Bay chofe a kòd sa pou konfime retour a. Pa pataje li.`,
      ).catch(() => {});
    }
  }

  // Notify buyer they'll be charged delivery fee twice
  if (delivery.buyerId) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.buyerId,
      userId: delivery.buyerId,
      type: "delivery_failed_pickup",
      isRead: false,
      message: `Machann nan pa t prezan pou chofe a. Ou pral peye frè livrezon an 2 fwa (ale + retou).`,
    }, req.log);
  }

  req.log.info({ deliveryId, driverUserId: userId }, "Delivery failed pickup reported");
  res.json({ success: true });
});

// POST /api/delivery/:id/confirm-return — driver enters seller's return code to complete the return trip
router.post("/delivery/:id/confirm-return", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const { code } = req.body;
  if (!code) { res.status(400).json({ error: "Return code required" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Forbidden" }); return; }
  if (delivery.status !== "failed_pickup") {
    res.status(400).json({ error: "Delivery is not in failed_pickup status" });
    return;
  }

  const returnGate = evaluatePinGate({
    attemptCount: delivery.returnCodeAttemptCount,
    lockedUntil: delivery.returnCodeLockedUntil,
    expiresAt: null,
    codeVerifiedAt: delivery.returnConfirmedAt,
  });
  if (!returnGate.ok) {
    res.status(returnGate.status).json({ error: returnGate.error, retryAfterMs: returnGate.retryAfterMs });
    return;
  }

  if (delivery.returnCode !== String(code)) {
    const failed = nextFailedPinState(delivery.returnCodeAttemptCount);
    await db.update(deliveriesTable).set({
      returnCodeAttemptCount: failed.pinAttemptCount,
      returnCodeLockedUntil: failed.pinLockedUntil,
      updatedAt: new Date(),
    }).where(eq(deliveriesTable.id, deliveryId));
    const remaining = Math.max(0, resolvePinMaxAttempts() - failed.pinAttemptCount);
    res.status(400).json({
      error: remaining > 0 ? "Invalid return code" : "Too many failed attempts. Try again later.",
      attemptsRemaining: remaining,
    });
    return;
  }

  const now = new Date();
  const returnFeeUsd = delivery.returnFeeUsd ?? delivery.feeUsd ?? 0;
  const driverReturnEarnings = Math.round(returnFeeUsd * DRIVER_COMMISSION_PCT * 100) / 100;

  // Atomic consumption — prevent duplicate return settlements
  const [markedReturn] = await db.transaction(async (tx) => {
    const rows = await tx
      .update(deliveriesTable)
      .set({
        status: "returned",
        returnConfirmedAt: now,
        returnCode: null,
        returnCodeAttemptCount: 0,
        returnCodeLockedUntil: null,
        updatedAt: now,
      })
      .where(and(
        eq(deliveriesTable.id, deliveryId),
        eq(deliveriesTable.status, "failed_pickup"),
        eq(deliveriesTable.driverUserId, userId),
        eq(deliveriesTable.returnCode, String(code)),
        isNull(deliveriesTable.returnConfirmedAt),
      ))
      .returning({ id: deliveriesTable.id });
    if (rows.length) await syncAutoPartsDelivery(tx, delivery, "returned");
    return rows;
  });

  if (!markedReturn) {
    res.status(409).json({ error: "Return already confirmed", alreadyProcessed: true });
    return;
  }

  // Credit driver with 80% of return fee
  if (driverReturnEarnings > 0) {
    const [driverWallet] = await db
      .select({ id: promoWalletTable.id })
      .from(promoWalletTable)
      .where(eq(promoWalletTable.userId, userId))
      .limit(1);

    if (driverWallet) {
      await db
        .update(promoWalletTable)
        .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${driverReturnEarnings}`, updatedAt: now })
        .where(eq(promoWalletTable.userId, userId));
    } else {
      await db.insert(promoWalletTable).values({ userId, balanceUsd: driverReturnEarnings });
    }
    await db.insert(walletTransactionsTable).values({
      userId,
      type: "delivery_return_earnings",
      amountUsd: driverReturnEarnings,
      paymentRef: `delivery-return-${deliveryId}`,
      status: "completed",
      note: `Kòb retou — livrezon #FL-${deliveryId}`,
    }).catch(() => {});
    await db
      .update(driversTable)
      .set({ earningsTotal: sql`${driversTable.earningsTotal} + ${driverReturnEarnings}` })
      .where(eq(driversTable.userId, userId))
      .catch(() => {});
  }

  // Notify buyer and seller that return is complete
  for (const uid of [delivery.buyerId, delivery.sellerId]) {
    if (!uid) continue;
    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.buyerId,
      userId: uid,
      type: "delivery_returned",
      isRead: false,
      message: `Chofe a fin konfime retou livrezon #FL-${deliveryId}.`,
    }, req.log);
  }

  req.log.info({ deliveryId, driverUserId: userId, driverReturnEarnings }, "Delivery return confirmed");
  res.json({ success: true, driverReturnEarnings });
});

// POST /api/delivery/:id/contact-driver — buyer/seller opens (or reuses) a delivery chat with the assigned driver
router.post("/delivery/:id/contact-driver", requireAuth, async (req, res): Promise<void> => {
  const userId = Number(req.userId);
  const deliveryId = parseInt(String(req.params.id), 10);
  if (!Number.isFinite(deliveryId) || deliveryId <= 0) {
    res.status(400).json({ error: "Invalid delivery id" });
    return;
  }

  const [delivery] = await db
    .select({
      id: deliveriesTable.id,
      buyerId: deliveriesTable.buyerId,
      sellerId: deliveriesTable.sellerId,
      driverUserId: deliveriesTable.driverUserId,
    })
    .from(deliveriesTable)
    .where(eq(deliveriesTable.id, deliveryId))
    .limit(1);

  if (!delivery) {
    res.status(404).json({ error: "Delivery not found" });
    return;
  }

  const isParty =
    Number(delivery.buyerId) === userId || Number(delivery.sellerId) === userId;
  if (!isParty) {
    res.status(403).json({ error: "Not your delivery" });
    return;
  }

  const driverUserId = Number(delivery.driverUserId);
  if (!Number.isFinite(driverUserId) || driverUserId <= 0) {
    res.status(400).json({ error: "No driver assigned yet" });
    return;
  }
  if (driverUserId === userId) {
    res.status(400).json({ error: "Cannot chat with yourself" });
    return;
  }

  const [driver] = await db
    .select({ id: usersTable.id, name: usersTable.name, avatar: usersTable.avatar })
    .from(usersTable)
    .where(eq(usersTable.id, driverUserId))
    .limit(1);
  if (!driver) {
    res.status(404).json({ error: "Driver not found" });
    return;
  }

  const [existing] = await db
    .select()
    .from(conversationsTable)
    .where(and(
      eq(conversationsTable.buyerId, userId),
      eq(conversationsTable.sellerId, driverUserId),
      eq(conversationsTable.conversationType, "delivery"),
      isNull(conversationsTable.listingId),
    ))
    .limit(1);

  const conversation = existing
    ?? (await db.insert(conversationsTable).values({
      listingId: null,
      buyerId: userId,
      sellerId: driverUserId,
      conversationType: "delivery",
      lastMessage: `Livrezon #${deliveryId}`,
      lastMessageAt: new Date(),
    }).returning())[0];

  res.json({
    conversationId: conversation.id,
    isNew: !existing,
    conversation: {
      id: conversation.id,
      listingId: null,
      listingTitle: `🚚 Livrezon #${deliveryId}`,
      listingImage: null,
      listingPrice: 0,
      otherUserId: driverUserId,
      otherUserName: driver.name,
      otherUserAvatar: driver.avatar,
      unreadCount: 0,
      lastMessage: conversation.lastMessage ?? null,
      lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    },
  });
});

// GET /api/delivery/tracking/:id — buyer/seller sees tracking
router.get("/delivery/tracking/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);

  const [delivery] = await db
    .select({
      id: deliveriesTable.id,
      status: deliveriesTable.status,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupAddress: deliveriesTable.pickupAddress,
      pickupCity: deliveriesTable.pickupCity,
      deliveryAddress: deliveriesTable.deliveryAddress,
      deliveryCity: deliveriesTable.deliveryCity,
      verificationCode: deliveriesTable.verificationCode,
      country: deliveriesTable.country,
      totalAmount: deliveriesTable.totalAmount,
      currency: deliveriesTable.currency,
      acceptedAt: deliveriesTable.acceptedAt,
      pickedUpAt: deliveriesTable.pickedUpAt,
      deliveredAt: deliveriesTable.deliveredAt,
      paymentHeldUntil: deliveriesTable.paymentHeldUntil,
      createdAt: deliveriesTable.createdAt,
      sellerId: deliveriesTable.sellerId,
      buyerId: deliveriesTable.buyerId,
      driverUserId: deliveriesTable.driverUserId,
      feeUsd: deliveriesTable.feeUsd,
      buyerAbsentAt: deliveriesTable.buyerAbsentAt,
      buyerRescheduleDeadline: deliveriesTable.buyerRescheduleDeadline,
      returnCode: deliveriesTable.returnCode,
      returnFeeUsd: deliveriesTable.returnFeeUsd,
      holdAmountUsd: deliveriesTable.holdAmountUsd,
      failedPickupAt: deliveriesTable.failedPickupAt,
      pickupPhotoUrl:  deliveriesTable.pickupPhotoUrl,
      dropoffPhotoUrl: deliveriesTable.dropoffPhotoUrl,
    })
    .from(deliveriesTable)
    .where(eq(deliveriesTable.id, deliveryId))
    .limit(1);

  if (!delivery) { res.status(404).json({ error: "Not found" }); return; }
  const canView = [delivery.sellerId, delivery.buyerId, delivery.driverUserId].includes(userId)
    || operationalTargetAllowed(req.user, delivery.country, delivery.deliveryCity);
  if (!canView) { res.status(403).json({ error: "Forbidden" }); return; }
  if (delivery.status === "cancelled") {
    res.status(410).json({ error: "This delivery was cancelled and is no longer available" });
    return;
  }

  // Fetch driver info if assigned (including vehicle fields)
  let driverInfo = null;
  if (delivery.driverUserId) {
    const [drv] = await db
      .select({
        name: usersTable.name,
        avatar: usersTable.avatar,
        phone: usersTable.phone,
        rating: driversTable.rating,
        deliveryCount: driversTable.deliveryCount,
        isOnline: driversTable.isOnline,
        vehicleType: driversTable.vehicleType,
        vehicleBrand: driversTable.vehicleBrand,
        vehicleModel: driversTable.vehicleModel,
        vehicleYear: driversTable.vehicleYear,
        vehicleColor: driversTable.vehicleColor,
        licensePlateNumber: driversTable.licensePlateNumber,
        photoFront: driversTable.photoFront,
        photoSide: driversTable.photoSide,
        facePhotoFront: driversTable.facePhotoFront,
        latitude: driversTable.latitude,
        longitude: driversTable.longitude,
        lastLocationAt: driversTable.lastLocationAt,
      })
      .from(usersTable)
      .leftJoin(driversTable, eq(driversTable.userId, usersTable.id))
      .where(eq(usersTable.id, delivery.driverUserId))
      .limit(1);
    driverInfo = drv ?? null;
  }

  // Buyer-only PIN; seller-only return code. Drivers never receive either via API.
  const responseDelivery = {
    ...delivery,
    verificationCode: userId === delivery.buyerId ? delivery.verificationCode : undefined,
    returnCode: userId === delivery.sellerId ? delivery.returnCode : undefined,
  };

  res.json({ delivery: responseDelivery, driver: driverInfo });
});

// GET /api/admin/deliveries — admin analytics panel
router.get("/admin/deliveries", requireAdmin, async (req, res): Promise<void> => {
  const { status, country } = req.query;
  const reviewId = Number(req.query.reviewId);

  const sellerUsers = alias(usersTable, "seller_users");
  const driverUsers = alias(usersTable, "driver_users");

  const conditions: ReturnType<typeof eq>[] = [];
  if (Number.isSafeInteger(reviewId) && reviewId > 0) conditions.push(eq(deliveriesTable.id, reviewId));
  if (status && status !== "all") conditions.push(eq(deliveriesTable.status, String(status)));
  if (country && country !== "all") conditions.push(eq(deliveriesTable.country, String(country)));

  conditions.push(operationalScopeWhere(req.user, deliveriesTable.country, deliveriesTable.deliveryCity));

  const deliveries = await db
    .select({
      id: deliveriesTable.id,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupCity: deliveriesTable.pickupCity,
      deliveryCity: deliveriesTable.deliveryCity,
      country: deliveriesTable.country,
      status: deliveriesTable.status,
      totalAmount: deliveriesTable.totalAmount,
      driverEarnings: deliveriesTable.driverEarnings,
      feeLocal: deliveriesTable.feeLocal,
      feeUsd: deliveriesTable.feeUsd,
      distanceKm: deliveriesTable.distanceKm,
      currency: deliveriesTable.currency,
      createdAt: deliveriesTable.createdAt,
      sellerName: sellerUsers.name,
      sellerAvatar: sellerUsers.avatar,
      sellerId: deliveriesTable.sellerId,
      buyerId: deliveriesTable.buyerId,
      driverUserId: deliveriesTable.driverUserId,
      listingId: deliveriesTable.listingId,
      transactionId: deliveriesTable.transactionId,
      driverName: driverUsers.name,
      driverAvatar: driverUsers.avatar,
      pickupPhotoUrl: deliveriesTable.pickupPhotoUrl,
      dropoffPhotoUrl: deliveriesTable.dropoffPhotoUrl,
    })
    .from(deliveriesTable)
    .leftJoin(sellerUsers, eq(deliveriesTable.sellerId, sellerUsers.id))
    .leftJoin(driverUsers, eq(deliveriesTable.driverUserId, driverUsers.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(deliveriesTable.createdAt))
    .limit(200);

  const { withDeliveryPreviews } = await import("../lib/adminPreviews");
  res.json({ deliveries: await withForceReviewInfo(await withDeliveryPreviews(deliveries)) });
});

// POST /api/admin/deliveries/:id/cancel — only Super Admin may force-cancel and refund
router.post("/admin/deliveries/:id/cancel", requireSuperAdmin, async (req, res): Promise<void> => {
  const deliveryId = Number(req.params.id);
  if (!deliveryId) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Delivery not found" }); return; }
  if (!operationalTargetAllowed(req.user, delivery.country, delivery.deliveryCity)) {
    res.status(403).json({ error: "Delivery is outside your assigned scope" }); return;
  }
  const now = new Date();
  const cancellation = await db.transaction(async (dbtx) => {
    // Lock the parent order before the delivery so cancel and code verification
    // cannot produce both a buyer refund and a seller payout.
    const lockedTxRows = delivery.transactionId
      ? await dbtx
          .select()
          .from(transactionsTable)
          .where(eq(transactionsTable.id, delivery.transactionId))
          .for("update")
      : [];
    const lockedTx = lockedTxRows[0];

    const [lockedDelivery] = await dbtx
      .select()
      .from(deliveriesTable)
      .where(eq(deliveriesTable.id, deliveryId))
      .for("update");
    if (!lockedDelivery) return { kind: "missing" as const };
    if (!operationalTargetAllowed(req.user, lockedDelivery.country, lockedDelivery.deliveryCity)) {
      return { kind: "outside_scope" as const };
    }
    if (
      lockedDelivery.status === "delivered" ||
      lockedDelivery.status === "cancelled" ||
      lockedDelivery.codeVerifiedAt !== null ||
      lockedDelivery.sellerPaymentReleased ||
      lockedTx?.escrowReleased
    ) {
      return { kind: "terminal" as const, status: lockedDelivery.status };
    }

    await dbtx
      .update(deliveriesTable)
      .set({ status: "cancelled", updatedAt: now })
      .where(eq(deliveriesTable.id, deliveryId));

    let refundedAmount: number | null = null;
    let buyerId: number | null = null;
    if (lockedTx) {
      buyerId = lockedTx.userId;
      refundedAmount = lockedTx.amount ?? 0;

      await dbtx
        .update(transactionsTable)
        .set({ orderStatus: "return_refunded" })
        .where(and(
          eq(transactionsTable.id, lockedTx.id),
          eq(transactionsTable.escrowReleased, false),
        ));

      const [existing] = await dbtx
        .select({ id: promoWalletTable.id })
        .from(promoWalletTable)
        .where(eq(promoWalletTable.userId, buyerId))
        .for("update");
      if (existing) {
        await dbtx
          .update(promoWalletTable)
          .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundedAmount}`, updatedAt: now })
          .where(eq(promoWalletTable.userId, buyerId));
      } else {
        await dbtx.insert(promoWalletTable).values({ userId: buyerId, balanceUsd: refundedAmount });
      }

      await dbtx.insert(walletTransactionsTable).values({
        userId: buyerId,
        type: "refund",
        amountUsd: refundedAmount,
        paymentRef: `delivery-cancel-refund-${deliveryId}`,
        status: "completed",
        note: `Admin anile livrezon #FL-${deliveryId} — $${refundedAmount.toFixed(2)} retounen nan Kat FM ou`,
      });
    }

    return { kind: "cancelled" as const, refundedAmount, buyerId };
  });

  if (cancellation.kind === "missing") {
    res.status(404).json({ error: "Delivery not found" });
    return;
  }
  if (cancellation.kind === "outside_scope") {
    res.status(403).json({ error: "Delivery is outside your assigned scope" });
    return;
  }
  if (cancellation.kind === "terminal") {
    res.status(409).json({
      error: "Delivery can no longer be cancelled because confirmation or payment already started",
      currentStatus: cancellation.status,
    });
    return;
  }

  if (cancellation.buyerId && cancellation.refundedAmount !== null) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: req.userId!,
      userId: cancellation.buyerId,
      type: "order_update",
      isRead: false,
      message: `Livrezon #FL-${deliveryId} anile pa admin. $${cancellation.refundedAmount.toFixed(2)} retounen nan Kat FM ou imedyatman.`,
    }, req.log);
  }

  const cancelReason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 600) : "";
  await logAdminAction(req, {
    actionType: "delivery_force_cancel", actionCategory: "delivery", riskLevel: "high",
    description: `Super Admin force-cancelled delivery #${deliveryId}${cancelReason ? `: ${cancelReason}` : ""}`,
    targetType: "delivery", targetId: deliveryId,
    afterState: { status: "cancelled", refundedAmount: cancellation.refundedAmount },
  });
  req.log.info({
    deliveryId,
    adminId: req.userId,
    refundedAmount: cancellation.refundedAmount,
  }, "Admin force-cancelled delivery");
  res.json({
    success: true,
    deliveryId,
    status: "cancelled",
    refundedAmount: cancellation.refundedAmount,
  });
});

// Staff verify delivery evidence and send a review request. No financial mutation.
router.post("/admin/deliveries/:id/force-review", requireAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!Number.isSafeInteger(id) || id <= 0 || reason.length < 5 || reason.length > 600) {
    res.status(400).json({ error: "Delivery ID and review reason (5–600 characters) required" }); return;
  }
  const result = await db.transaction(async tx => {
    const [delivery] = await tx.select().from(deliveriesTable).where(eq(deliveriesTable.id, id)).for("update");
    if (!delivery) return "missing";
    if (!operationalTargetAllowed(req.user, delivery.country, delivery.deliveryCity)) return "forbidden";
    if (!["picked_up", "on_the_way", "arrived", "buyer_absent"].includes(delivery.status) ||
        delivery.codeVerifiedAt || delivery.sellerPaymentReleased) return "ineligible";
    const added = await tx.execute(sql`INSERT INTO delivery_force_reviews(delivery_id,requested_by,requested_at,reason,status)
      VALUES(${id},${req.userId!},now(),${reason},'requested') ON CONFLICT DO NOTHING RETURNING delivery_id`);
    if (!added.rows.length) return "existing";
    await enqueueForceReviewAlerts(tx, delivery, req.userId!, "requested");
    return "created";
  });
  if (result === "missing") { res.status(404).json({error:"Delivery not found"}); return; }
  if (result === "forbidden") { res.status(403).json({error:"Delivery is outside your assigned scope"}); return; }
  if (result === "ineligible") { res.status(409).json({error:"Delivery is not eligible for forced completion"}); return; }
  if (result === "created") flushForceReviewEvents();
  res.status(result === "created" ? 201 : 200).json({success:true, existing: result === "existing"});
});

// POST /api/admin/deliveries/:id/force-complete — only Super Admin may force-complete
// Releases escrow to seller + credits driver FM wallet exactly like the verify-code flow
router.post("/admin/deliveries/:id/force-complete", requireSuperAdmin, async (req, res): Promise<void> => {
  const deliveryId = Number(req.params.id);
  if (!deliveryId) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db.select().from(deliveriesTable).where(eq(deliveriesTable.id, deliveryId)).limit(1);
  if (!delivery) { res.status(404).json({ error: "Delivery not found" }); return; }
  if (!operationalTargetAllowed(req.user, delivery.country, delivery.deliveryCity)) {
    res.status(403).json({ error: "Delivery is outside your assigned scope" }); return;
  }
  if (delivery.status === "delivered") {
    res.status(409).json({ error: "Already delivered" }); return;
  }
  if (delivery.status === "cancelled") {
    res.status(400).json({ error: "Cannot complete a cancelled delivery" }); return;
  }

  const now = new Date();

  // 1. Mark delivery complete
  const completed = await db.transaction(async (tx) => {
    const rows = await tx.update(deliveriesTable).set({
      status: "delivered",
      deliveredAt: now,
      codeVerifiedAt: now,
      paymentHeldUntil: delivery.transactionId ? dueForCountry(now, delivery.country) : now,
      sellerPaymentReleased: !delivery.transactionId,
      sellerPaymentReleasedAt: delivery.transactionId ? null : now,
      updatedAt: now,
    }).where(and(
      eq(deliveriesTable.id, deliveryId),
      operationalScopeWhere(req.user, deliveriesTable.country, deliveriesTable.deliveryCity),
      inArray(deliveriesTable.status, ["picked_up", "on_the_way", "arrived", "buyer_absent"]),
      sql`EXISTS (SELECT 1 FROM delivery_force_reviews r WHERE r.delivery_id=${deliveryId} AND r.status='requested')`,
      isNull(deliveriesTable.codeVerifiedAt),
      eq(deliveriesTable.sellerPaymentReleased, false),
    )).returning({ id: deliveriesTable.id });
    if (rows.length) {
      const claimed = await tx.execute(sql`UPDATE delivery_force_reviews SET status='processing', claimed_by=${req.userId!},
        claimed_at=now(),updated_at=now() WHERE delivery_id=${deliveryId} AND status='requested' RETURNING delivery_id`);
      if (!claimed.rows.length) throw new Error("Force review claim changed");
      await syncAutoPartsDelivery(tx, delivery, "delivered");
      await enqueueForceReviewAlerts(tx, delivery, req.userId!, "processing");
    }
    return rows;
  });

  if (completed.length === 0) {
    res.status(409).json({ error: "No pending reviewed request or delivery status changed" });
    return;
  }

  flushForceReviewEvents();

  // 2. Release product escrow to seller
  if (delivery.transactionId) {
    await releaseEscrow(delivery.transactionId, "buyer").catch((err: unknown) => {
      req.log.error({ err, deliveryId }, "Force-complete: escrow release failed");
    });
  }

  // 3. Credit driver FM wallet (80% of fee + tip if any)
  if (delivery.driverUserId) {
    const baseFee =
      delivery.driverEarnings ??
      (delivery.feeUsd != null ? Math.round(delivery.feeUsd * 0.80 * 100) / 100 : 0);
    const tipAmt = delivery.tipUsd != null && delivery.tipUsd > 0 ? delivery.tipUsd : 0;
    const driverPay = Math.round((baseFee + tipAmt) * 100) / 100;

    if (driverPay > 0) {
      const [existing] = await db.select({ id: promoWalletTable.id })
        .from(promoWalletTable).where(eq(promoWalletTable.userId, delivery.driverUserId)).limit(1);
      if (existing) {
        await db.update(promoWalletTable)
          .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${driverPay}`, updatedAt: now })
          .where(eq(promoWalletTable.userId, delivery.driverUserId));
      } else {
        await db.insert(promoWalletTable).values({ userId: delivery.driverUserId, balanceUsd: driverPay });
      }
      await db.insert(walletTransactionsTable).values({
        userId: delivery.driverUserId,
        type: "delivery_earnings",
        amountUsd: driverPay,
        paymentRef: `delivery-force-${deliveryId}`,
        status: "completed",
        note: `Peman chauffè — livrezon #FL-${deliveryId} (fini pa admin)`,
      }).catch(() => {});
      // Update driver lifetime stats
      await db.update(driversTable).set({
        deliveryCount: sql`${driversTable.deliveryCount} + 1`,
        earningsTotal: sql`${driversTable.earningsTotal} + ${driverPay}`,
      }).where(eq(driversTable.userId, delivery.driverUserId)).catch(() => {});
      // Notify driver
      await safeNotify({
      referenceId: deliveryId,
      actorId: req.userId!,
      userId: delivery.driverUserId,
        type: "delivery_paid",
        isRead: false,
        message: `💰 $${driverPay.toFixed(2)} kredite nan Kat FM ou — livrezon #FL-${deliveryId} fini pa admin.`,
    }, req.log);
    }
  }

  // 4. Notify buyer
  if (delivery.buyerId) {
    await safeNotify({
      referenceId: deliveryId,
      actorId: delivery.buyerId,
      userId: delivery.buyerId,
      type: "order_update",
      isRead: false,
      message: `Livrezon #FL-${deliveryId} ou a fini avèk siksè (konfime pa admin). Mèsi pou konfyans ou!`,
    }, req.log);
  }

  await db.transaction(async tx => {
    const marked = await tx.execute(sql`UPDATE delivery_force_reviews SET status='completed',completed_at=now(),updated_at=now()
      WHERE delivery_id=${deliveryId} AND status='processing' AND claimed_by=${req.userId!} RETURNING delivery_id`);
    if (marked.rows.length) await enqueueForceReviewAlerts(tx, delivery, req.userId!, "completed");
  });
  flushForceReviewEvents();
  await logAdminAction(req, {
    actionType: "delivery_force_complete", actionCategory: "delivery", riskLevel: "high",
    description: `Super Admin force-completed delivery #${deliveryId}`,
    targetType: "delivery", targetId: deliveryId, beforeState: { status: delivery.status },
    afterState: { status: "delivered" },
  });
  req.log.info({ deliveryId, adminId: req.userId }, "Admin force-completed delivery");
  res.json({ success: true, deliveryId, status: "delivered" });
});

// ── Driver GPS / Online Status ─────────────────────────────────────────────────

// GET /api/delivery/driver/zones — return department→commune map for the preference UI
router.get("/delivery/driver/zones", requireAuth, async (_req, res): Promise<void> => {
  const payload = haitiZonesApiPayload();
  res.json({
    ...payload,
    // Back-compat for older clients that expect departments as a map
    departments: payload.communesByDepartment,
  });
});

// PATCH /api/delivery/driver/location — update GPS + online toggle + zone preference
router.patch("/delivery/driver/location", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const { latitude, longitude, commune, zone, isOnline, department, workZones, communes } = req.body;

  const [driver] = await db.select({ id: driversTable.id, status: driversTable.status }).from(driversTable).where(eq(driversTable.userId, userId)).limit(1);
  if (!driver) { res.status(403).json({ error: "Not a driver" }); return; }

  const zoneUpdate: Record<string, unknown> = {};
  const wantsZoneUpdate =
    department != null || commune != null || workZones != null || communes != null || zone != null;
  if (wantsZoneUpdate) {
    const communeList: string[] = Array.isArray(workZones)
      ? workZones.map(String)
      : Array.isArray(communes)
        ? communes.map(String)
        : commune
          ? [String(commune)]
          : parseWorkZonesJson(typeof zone === "string" && zone.trim().startsWith("[") ? zone : null);

    if (department != null || communeList.length > 0) {
      const validated = validateWorkZones({
        department: department != null ? String(department) : undefined,
        communes: communeList,
      });
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      zoneUpdate.department = validated.department;
      zoneUpdate.workZones = JSON.stringify(validated.communes);
      zoneUpdate.commune = validated.communes[0] ?? null;
      zoneUpdate.zone = validated.communes.length > 0
        ? `${validated.department}: ${validated.communes.join(", ")}`
        : validated.department;
    } else if (zone != null) {
      zoneUpdate.zone = String(zone);
    }
  }

  if (isOnline === true && driver.status !== "active") {
    res.status(403).json({ error: "Only approved drivers can go online" });
    return;
  }

  const now = new Date();
  await db.update(driversTable).set({
    ...(latitude != null ? { latitude: Number(latitude) } : {}),
    ...(longitude != null ? { longitude: Number(longitude) } : {}),
    ...zoneUpdate,
    ...(isOnline != null ? { isOnline: Boolean(isOnline) } : {}),
    ...(latitude != null ? { lastLocationAt: now } : {}),
  } as any).where(eq(driversTable.userId, userId));

  // Broadcast real-time GPS to delivery watchers (buyer + seller) and admin room
  if (latitude != null && longitude != null) {
    const locationPayload = {
      lat: Number(latitude),
      lng: Number(longitude),
      updatedAt: now.toISOString(),
    };
    // Find this driver's active delivery to broadcast to its room
    db.select({ id: deliveriesTable.id })
      .from(deliveriesTable)
      .where(and(
        eq(deliveriesTable.driverUserId, userId),
        inArray(deliveriesTable.status, ["driver_assigned", "arrived_pickup", "picked_up", "on_the_way", "arrived", "seller_delivering", "seller_arrived"]),
      ))
      .limit(1)
      .then(([active]) => {
        if (active) {
          emitDriverLocation(active.id, { ...locationPayload, deliveryId: active.id });
        }
      })
      .catch(() => {});
    // Also broadcast to admin live-map room
    emitAdminDriverUpdate({ userId, ...locationPayload });
  }

  res.json({ success: true });
});

// GET /api/admin/drivers/live — all online drivers with GPS for live map
router.get("/admin/drivers/live", requireAdmin, async (req, res): Promise<void> => {
  const isSuperAdmin = (req.user as any)?.isSuperAdmin ?? false;
  const adminCountry = req.user?.country;

  const rows = await db
    .select({
      id: driversTable.id,
      userId: driversTable.userId,
      name: usersTable.name,
      avatar: usersTable.avatar,
      phone: usersTable.phone,
      latitude: driversTable.latitude,
      longitude: driversTable.longitude,
      lastLocationAt: driversTable.lastLocationAt,
      isOnline: driversTable.isOnline,
      commune: driversTable.commune,
      zone: driversTable.zone,
      vehicleType: driversTable.vehicleType,
      vehicleBrand: driversTable.vehicleBrand,
      vehicleModel: driversTable.vehicleModel,
      vehicleColor: driversTable.vehicleColor,
      licensePlateNumber: driversTable.licensePlateNumber,
      rating: driversTable.rating,
      deliveryCount: driversTable.deliveryCount,
      status: driversTable.status,
      country: usersTable.country,
    })
    .from(driversTable)
    .leftJoin(usersTable, eq(driversTable.userId, usersTable.id))
    .where(
      isSuperAdmin
        ? eq(driversTable.isOnline, true)
        : and(eq(driversTable.isOnline, true), adminCountry ? eq(usersTable.country, adminCountry) : undefined),
    )
    .orderBy(desc(driversTable.lastLocationAt))
    .limit(500);

  res.json({ drivers: rows, total: rows.length });
});

// GET /api/delivery/driver/stats — driver dashboard stats
router.get("/delivery/driver/stats", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const isStaffAdmin = !!(req.user?.isAdmin || req.user?.isSuperAdmin);
  const [driver] = await db.select().from(driversTable).where(eq(driversTable.userId, userId)).limit(1);
  if (!driver) {
    if (isStaffAdmin) {
      res.json({
        driver: {
          id: null,
          userId,
          status: "active",
          isOnline: true,
          country: "Haiti",
          department: null,
          commune: null,
          workZones: [],
        },
        stats: {
          deliveriesToday: 0,
          earningsTodayHtg: 0,
          earningsWeekHtg: 0,
          earningsMonthHtg: 0,
          completedTotal: 0,
          earningsTotalUsd: 0,
          availableCount: 0,
          activeCount: 0,
          currency: "HTG",
        },
        isAdminView: true,
      });
      return;
    }
    res.status(404).json({ error: "Not a driver" });
    return;
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startOfWeek = new Date(startOfDay);
  startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7)); // Monday
  const startOfMonth = new Date(startOfDay.getFullYear(), startOfDay.getMonth(), 1);

  const deliveredRows = await db
    .select({
      id: deliveriesTable.id,
      driverEarnings: deliveriesTable.driverEarnings,
      feeLocal: deliveriesTable.feeLocal,
      feeUsd: deliveriesTable.feeUsd,
      deliveredAt: deliveriesTable.deliveredAt,
    })
    .from(deliveriesTable)
    .where(and(
      eq(deliveriesTable.driverUserId, userId),
      eq(deliveriesTable.status, "delivered"),
    ))
    .orderBy(desc(deliveriesTable.deliveredAt))
    .limit(500);

  const htgRate = await getExchangeRate().catch(() => 130);
  const toHtg = (row: { driverEarnings: number | null; feeLocal: number | null; feeUsd: number | null }) => {
    if (row.feeLocal != null && row.feeUsd != null && row.feeUsd > 0 && row.driverEarnings != null) {
      return Math.round((row.driverEarnings / row.feeUsd) * row.feeLocal);
    }
    if (row.driverEarnings != null) return Math.round(row.driverEarnings * htgRate);
    return 0;
  };

  const inRange = (iso: Date | string | null | undefined, from: Date) => {
    if (!iso) return false;
    return new Date(iso).getTime() >= from.getTime();
  };

  const todayRows = deliveredRows.filter((r) => inRange(r.deliveredAt, startOfDay));
  const weekRows = deliveredRows.filter((r) => inRange(r.deliveredAt, startOfWeek));
  const monthRows = deliveredRows.filter((r) => inRange(r.deliveredAt, startOfMonth));

  const availableCountRows = driver.isOnline
    ? await db
        .select({ id: deliveriesTable.id })
        .from(deliveriesTable)
        .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
        .where(and(
          eq(deliveriesTable.status, "waiting"),
          autoPartsDispatchable(),
          or(
        and(
          isNull(deliveriesTable.transactionId),
          or(
            isNotNull(deliveriesTable.autopartsOrderId),
            isNotNull(deliveriesTable.wholesaleOrderId),
          ),
        ),
        notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
      ),
          eq(deliveriesTable.country, driver.country),
          or(
            eq(deliveriesTable.deliveryMethod, "motorcycle"),
            eq(deliveriesTable.deliveryMethod, "car"),
          ),
          buildDriverZoneFilter(driver),
        ))
        .limit(200)
    : [];

  const activeMine = await db
    .select({ id: deliveriesTable.id })
    .from(deliveriesTable)
    .where(and(
      eq(deliveriesTable.driverUserId, userId),
      inArray(deliveriesTable.status, [
        "driver_assigned", "arrived_pickup", "picked_up", "on_the_way", "arrived",
      ]),
    ))
    .limit(50);

  const sumHtg = (rows: typeof deliveredRows) => rows.reduce((s, r) => s + toHtg(r), 0);

  res.json({
    driver: {
      ...driver,
      workZones: parseWorkZonesJson(driver.workZones),
    },
    stats: {
      deliveriesToday: todayRows.length,
      earningsTodayHtg: sumHtg(todayRows),
      earningsWeekHtg: sumHtg(weekRows),
      earningsMonthHtg: sumHtg(monthRows),
      completedTotal: driver.deliveryCount,
      earningsTotalUsd: driver.earningsTotal,
      availableCount: availableCountRows.length,
      activeCount: activeMine.length,
      currency: "HTG",
      exchangeRate: htgRate,
    },
  });
});

// PATCH /api/admin/delivery/applications/:id/reactivate — re-approve suspended
router.patch("/admin/delivery/applications/:id/reactivate", requireAdmin, async (req, res): Promise<void> => {
  const appId = parseInt(String(req.params.id), 10);
  const adminId = req.userId!;

  const [app] = await db.select().from(driverApplicationsTable).where(eq(driverApplicationsTable.id, appId)).limit(1);
  if (!app) { res.status(404).json({ error: "Application not found" }); return; }

  await db.update(driverApplicationsTable)
    .set({ status: "approved", reviewedById: adminId, reviewedAt: new Date() })
    .where(eq(driverApplicationsTable.id, appId));

  await db.update(driversTable).set({ status: "active" }).where(eq(driversTable.userId, app.userId));

  await safeNotify({
      actorId: adminId,
      userId: app.userId,
    type: "driver_approved",
    isRead: false,
    }, req.log);

  res.json({ success: true });
});

// POST /api/delivery/calculate-price — real-time pricing calculation
// Uses OSRM for road distance (falls back to Haversine if OSRM unavailable).
// All distance calculations are backend-only for anti-fraud security.
router.post("/delivery/calculate-price", requireAuth, async (req, res): Promise<void> => {
  const { sellerCity, buyerCity, country, method, listingPriceUsd } = req.body;
  if (!sellerCity || !buyerCity || !country || !method) {
    res.status(400).json({ error: "Missing required fields: sellerCity, buyerCity, country, method" });
    return;
  }
  if (!DELIVERY_COUNTRIES.includes(country)) {
    res.status(400).json({ error: "Flexa drivers are only available in Haiti" });
    return;
  }
  try {
    const htgRate = await getExchangeRate();

    // Try OSRM for real road distance (more accurate than straight-line)
    let overrideDistanceKm: number | undefined;
    let usedRoadDistance = false;
    const sellerCoords = lookupCity(String(sellerCity));
    const buyerCoords  = lookupCity(String(buyerCity));
    if (sellerCoords && buyerCoords) {
      const osrm = await getOsrmDistanceKm(
        sellerCoords[0], sellerCoords[1],
        buyerCoords[0],  buyerCoords[1],
      );
      if (osrm != null) {
        overrideDistanceKm = osrm;
        usedRoadDistance   = true;
      } else {
        // Haversine fallback (straight-line)
        overrideDistanceKm = Math.max(0.1, haversineKm(
          sellerCoords[0], sellerCoords[1],
          buyerCoords[0],  buyerCoords[1],
        ));
      }
    }

    const itemPrice = listingPriceUsd != null ? parseFloat(String(listingPriceUsd)) : 0;

    const result = calculateDeliveryPrice(
      String(sellerCity), String(buyerCity), String(country), String(method),
      htgRate, overrideDistanceKm, usedRoadDistance, isNaN(itemPrice) ? 0 : itemPrice,
    );
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message ?? "Calculation failed" });
  }
});

// GET /api/driver/delivery-history — driver sees their own delivery history
router.get("/driver/delivery-history", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const isStaffAdmin = !!(req.user?.isAdmin || req.user?.isSuperAdmin);
  const [driver] = await db
    .select({ id: driversTable.id })
    .from(driversTable)
    .where(eq(driversTable.userId, userId))
    .limit(1);
  if (!driver) {
    if (isStaffAdmin) { res.json({ deliveries: [], isAdminView: true }); return; }
    res.status(403).json({ error: "Not a driver" });
    return;
  }

  const deliveries = await db
    .select({
      id: deliveriesTable.id,
      deliveryMethod: deliveriesTable.deliveryMethod,
      pickupAddress: deliveriesTable.pickupAddress,
      pickupCity: deliveriesTable.pickupCity,
      deliveryAddress: deliveriesTable.deliveryAddress,
      deliveryCity: deliveriesTable.deliveryCity,
      country: deliveriesTable.country,
      status: deliveriesTable.status,
      feeUsd: deliveriesTable.feeUsd,
      driverEarnings: deliveriesTable.driverEarnings,
      distanceKm: deliveriesTable.distanceKm,
      createdAt: deliveriesTable.createdAt,
      acceptedAt: deliveriesTable.acceptedAt,
      pickedUpAt: deliveriesTable.pickedUpAt,
      deliveredAt: deliveriesTable.deliveredAt,
    })
    .from(deliveriesTable)
    .where(eq(deliveriesTable.driverUserId, userId))
    .orderBy(desc(deliveriesTable.createdAt))
    .limit(200);

  res.json({ deliveries });
});

// GET /api/delivery/cities — list available cities per country
router.get("/delivery/cities", requireAuth, async (req, res): Promise<void> => {
  const country = String(req.query.country ?? "");
  res.json({ cities: getAvailableCities(country) });
});

// POST /api/delivery — seller creates delivery for an order
router.post("/delivery", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const {
    transactionId, listingId, buyerId, deliveryMethod,
    pickupAddress, pickupCity, deliveryAddress, deliveryCity,
    country, sellerNote, feeUsd, feeLocal, distanceKm, tipUsd, speedTier,
  } = req.body;

  // Flexa Restaurant food orders are business-managed — Flexa Driver must never transport them.
  if (req.body?.restaurantOrderId || req.body?.flexaModule === "restaurant" || req.body?.module === "restaurant") {
    res.status(400).json({
      error: "Flexa Driver cannot transport Flexa Restaurant food orders",
      policy: "Restaurants, Food Trucks, and Home Kitchens manage their own food delivery or pickup.",
    });
    return;
  }

  if (!deliveryMethod || !country || !deliveryAddress) {
    res.status(400).json({ error: "Missing required fields" });
    return;
  }

  if (!DELIVERY_COUNTRIES.includes(country)) {
    res.status(400).json({ error: "Flexa drivers are only available in Haiti" });
    return;
  }

  const transactionIdNum = Number.parseInt(String(transactionId), 10);
  const suppliedListingId = Number.parseInt(String(listingId), 10);
  const suppliedBuyerId = Number.parseInt(String(buyerId), 10);
  if (!Number.isInteger(transactionIdNum) || transactionIdNum <= 0) {
    res.status(400).json({ error: "A valid purchase transaction is required" });
    return;
  }

  const [order] = await db
    .select({
      listingId: transactionsTable.listingId,
      buyerId: transactionsTable.userId,
      sellerUserId: transactionsTable.sellerUserId,
      paymentStatus: transactionsTable.paymentStatus,
      type: transactionsTable.type,
      listingCountry: transactionsTable.listingCountry,
      deliveryMethod: transactionsTable.deliveryMethod,
      deliveryFeeUsd: transactionsTable.deliveryFeeUsd,
    })
    .from(transactionsTable)
    .where(eq(transactionsTable.id, transactionIdNum))
    .limit(1);
  if (!order || order.type !== "purchase" || order.paymentStatus !== "completed" || !order.listingId) {
    res.status(409).json({ error: "Delivery requires a completed purchase order" });
    return;
  }

  const [listing] = await db
    .select({
      sellerId: listingsTable.sellerId,
      country: listingsTable.country,
      deliveryMethod: listingsTable.deliveryMethod,
    })
    .from(listingsTable)
    .where(eq(listingsTable.id, order.listingId))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Order listing not found" });
    return;
  }
  if (listing.sellerId !== userId || (order.sellerUserId !== null && order.sellerUserId !== userId)) {
    res.status(403).json({ error: "You can only create delivery for an item you sold" });
    return;
  }
  if (
    (Number.isInteger(suppliedListingId) && suppliedListingId !== order.listingId) ||
    (Number.isInteger(suppliedBuyerId) && suppliedBuyerId !== order.buyerId)
  ) {
    res.status(409).json({ error: "Delivery order details do not match the purchase" });
    return;
  }

  const canonicalCountry = order.listingCountry ?? listing.country;
  if (!canonicalCountry || !DELIVERY_COUNTRIES.includes(canonicalCountry) || canonicalCountry !== String(country)) {
    res.status(409).json({ error: "Delivery country does not match the purchase" });
    return;
  }
  const canonicalDeliveryMethod = order.deliveryMethod ?? listing.deliveryMethod ?? String(deliveryMethod);
  if(canonicalDeliveryMethod==="self_delivery"){res.status(409).json({error:"Use seller delivery"});return;}
  if (canonicalDeliveryMethod !== String(deliveryMethod)) {
    res.status(409).json({ error: "Delivery method does not match the purchase" });
    return;
  }

  // Pre-compute driver earnings (85% of fee) — tip is 100% separate
  const feeUsdNum = order.deliveryFeeUsd ?? (feeUsd != null ? parseFloat(String(feeUsd)) : null);
  const driverEarningsNum = feeUsdNum != null ? Math.round(feeUsdNum * DRIVER_COMMISSION_PCT * 100) / 100 : null;
  const tipUsdNum = tipUsd != null && parseFloat(String(tipUsd)) > 0 ? parseFloat(parseFloat(String(tipUsd)).toFixed(2)) : null;

  // Generate unique tracking number (retry up to 5 times on collision)
  let trackingNumber = generateTrackingNumber();
  for (let attempt = 0; attempt < 5; attempt++) {
    const [existing] = await db.select({ id: deliveriesTable.id })
      .from(deliveriesTable)
      .where(eq(deliveriesTable.trackingNumber, trackingNumber))
      .limit(1);
    if (!existing) break;
    trackingNumber = generateTrackingNumber();
  }

  const creation = await db.transaction(async (dbtx) => {
    // One canonical delivery per purchase. Locking the order closes the race
    // between duplicate create requests without relying on client behavior.
    await dbtx.execute(sql`SELECT id FROM transactions WHERE id = ${transactionIdNum} FOR UPDATE`);
    const [freshOrder] = await dbtx
      .select({
        buyerId: transactionsTable.userId,
        listingId: transactionsTable.listingId,
        sellerUserId: transactionsTable.sellerUserId,
        paymentStatus: transactionsTable.paymentStatus,
        type: transactionsTable.type,
        orderStatus: transactionsTable.orderStatus,
        escrowReleased: transactionsTable.escrowReleased,
      })
      .from(transactionsTable)
      .where(eq(transactionsTable.id, transactionIdNum))
      .limit(1);
    if (
      !freshOrder ||
      freshOrder.type !== "purchase" ||
      freshOrder.paymentStatus !== "completed" ||
      freshOrder.escrowReleased ||
      ["cancelled", "delivered", "completed", "return_refunded"].includes(freshOrder.orderStatus) ||
      freshOrder.listingId !== order.listingId ||
      freshOrder.buyerId !== order.buyerId ||
      (freshOrder.sellerUserId !== null && freshOrder.sellerUserId !== userId)
    ) {
      return { kind: "ineligible" as const };
    }

    const [existingDelivery] = await dbtx
      .select({ id: deliveriesTable.id })
      .from(deliveriesTable)
      .where(eq(deliveriesTable.transactionId, transactionIdNum))
      .limit(1);
    if (existingDelivery) return { kind: "exists" as const };

    const [created] = await dbtx
      .insert(deliveriesTable)
      .values({
        transactionId: transactionIdNum,
        listingId: order.listingId,
        sellerId: listing.sellerId,
        buyerId: order.buyerId,
        deliveryMethod: canonicalDeliveryMethod,
        pickupAddress: pickupAddress ? String(pickupAddress) : null,
        pickupCity: pickupCity ? String(pickupCity) : null,
        deliveryAddress: String(deliveryAddress),
        deliveryCity: deliveryCity ? String(deliveryCity) : null,
        country: canonicalCountry,
        status: canonicalDeliveryMethod === "self" ? "on_the_way" : "waiting",
        sellerNote: sellerNote ? String(sellerNote).slice(0, 500) : null,
        currency: "USD",
        feeUsd: feeUsdNum,
        feeLocal: feeLocal != null ? parseFloat(String(feeLocal)) : null,
        distanceKm: distanceKm != null ? parseFloat(String(distanceKm)) : null,
        driverEarnings: driverEarningsNum,
        tipUsd: tipUsdNum,
        speedTier: speedTier ? String(speedTier) : null,
        holdAmountUsd: 10,
        trackingNumber,
      } as any)
      .returning();
    return { kind: "created" as const, delivery: created };
  });
  if (creation.kind === "ineligible") {
    res.status(409).json({ error: "This order is no longer eligible for delivery" });
    return;
  }
  if (creation.kind === "exists") {
    res.status(409).json({ error: "A delivery already exists for this order" });
    return;
  }
  const delivery = creation.delivery;

  // Email buyer with tracking number + link
  const buyerIdNum = order.buyerId;
  db.select({ email: usersTable.email, name: usersTable.name })
    .from(usersTable)
    .where(eq(usersTable.id, buyerIdNum))
    .limit(1)
    .then(([buyer]) => {
      if (buyer?.email) {
        const trackingUrl = `https://flexamarket.com/track/${trackingNumber}`;
        const emailOpts = deliveryCreatedEmail({
          buyerName: buyer.name ?? "Kliyan",
          trackingNumber,
          trackingUrl,
          deliveryCity: deliveryCity ? String(deliveryCity) : (country ?? ""),
          deliveryMethod: canonicalDeliveryMethod,
        });
        sendEmail({ to: buyer.email, ...emailOpts }).catch(() => {});
      }
    }).catch(() => {});

  res.status(201).json({ delivery });
});

// ── GET /api/track/:trackingNumber — PUBLIC, no auth required ─────────────────
// Returns safe public tracking info: status, timeline, driver first name only.
// Never exposes verification code, phone, addresses, GPS, PIN, payment, or IDs.
router.get("/track/:trackingNumber", async (req, res): Promise<void> => {
  const tn = normalizeTrackingNumber(String(req.params.trackingNumber || ""));
  if (!validPublicTrackingNumber(tn)) {
    res.status(400).json({ error: "Fòma nimewo tracking envalid (FM-XXXXXXXXX)" });
    return;
  }

  const ip =
    String(req.headers["x-forwarded-for"] || "")
      .split(",")[0]
      ?.trim() ||
    req.ip ||
    "unknown";
  const rate = consumePublicTrackRateLimit(ip);
  if (!rate.ok) {
    res.setHeader("Retry-After", String(rate.retryAfterSec));
    res.status(429).json({ error: "Too many tracking requests. Please try again later." });
    return;
  }

  let delivery:
    | {
        trackingNumber: string | null;
        status: string | null;
        deliveryCity: string | null;
        pickupCity: string | null;
        country: string | null;
        createdAt: Date | null;
        acceptedAt: Date | null;
        pickedUpAt: Date | null;
        arrivedAt: Date | null;
        deliveredAt: Date | null;
        updatedAt: Date | null;
        driverUserId: number | null;
      }
    | undefined;

  try {
    const rows = await db
      .select({
        trackingNumber: sql<string>`deliveries.tracking_number`,
        status: deliveriesTable.status,
        deliveryCity: deliveriesTable.deliveryCity,
        pickupCity: deliveriesTable.pickupCity,
        country: deliveriesTable.country,
        createdAt: deliveriesTable.createdAt,
        acceptedAt: deliveriesTable.acceptedAt,
        pickedUpAt: deliveriesTable.pickedUpAt,
        arrivedAt: deliveriesTable.arrivedAt,
        deliveredAt: deliveriesTable.deliveredAt,
        updatedAt: deliveriesTable.updatedAt,
        driverUserId: deliveriesTable.driverUserId,
      })
      .from(deliveriesTable)
      .where(sql`deliveries.tracking_number = ${tn}`)
      .limit(1);
    delivery = rows[0];
  } catch (err) {
    req.log?.error?.({ err, tn }, "Public track lookup failed");
    res.status(503).json({ error: "Unable to load tracking. Please try again." });
    return;
  }

  if (!delivery) {
    res.status(404).json({ error: "Tracking number not found. Check it and try again." });
    return;
  }

  // Fetch only public-safe driver info (first name + vehicle type only)
  let driverFirstName: string | null = null;
  let driverVehicleType: string | null = null;
  let estimatedMinutes: number | null = null;
  const driverUserId = delivery.driverUserId;

  if (driverUserId) {
    try {
      const [drv] = await db
        .select({
          name: usersTable.name,
          vehicleType: driversTable.vehicleType,
          latitude: driversTable.latitude,
          longitude: driversTable.longitude,
        })
        .from(usersTable)
        .leftJoin(driversTable, eq(driversTable.userId, usersTable.id))
        .where(eq(usersTable.id, driverUserId))
        .limit(1);

      if (drv) {
        driverFirstName = drv.name ? drv.name.split(" ")[0] : null;
        driverVehicleType = drv.vehicleType ?? null;
        // Existing ETA estimate from city centroids (minutes only — no invented calendar date).
        if (drv.latitude != null && drv.longitude != null && delivery.deliveryCity) {
          const CITY_COORDS: Record<string, [number, number]> = {
            "Port-au-Prince": [18.5392, -72.3288],
            "Pétion-Ville": [18.5128, -72.2872],
            Delmas: [18.5494, -72.3072],
            "Croix-des-Bouquets": [18.5769, -72.2217],
            Tabarre: [18.5844, -72.2711],
            "Cap-Haïtien": [19.7580, -72.2003],
          };
          const cityKey = Object.keys(CITY_COORDS).find((k) =>
            delivery.deliveryCity!.toLowerCase().includes(k.toLowerCase()),
          );
          if (cityKey) {
            const [dlat, dlng] = CITY_COORDS[cityKey]!;
            const dLat = ((dlat - drv.latitude) * Math.PI) / 180;
            const dLon = ((dlng - drv.longitude) * Math.PI) / 180;
            const a =
              Math.sin(dLat / 2) ** 2 +
              Math.cos((drv.latitude * Math.PI) / 180) *
                Math.cos((dlat * Math.PI) / 180) *
                Math.sin(dLon / 2) ** 2;
            const km = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            estimatedMinutes = Math.max(1, Math.round((km / 30) * 60));
          }
        }
      }
    } catch (err) {
      req.log?.warn?.({ err }, "Public track driver enrich failed");
    }
  }

  const shipment = toPublicTrackingShipment(
    {
      trackingNumber: delivery.trackingNumber,
      status: delivery.status,
      deliveryCity: delivery.deliveryCity,
      pickupCity: delivery.pickupCity,
      country: delivery.country,
      createdAt: delivery.createdAt,
      acceptedAt: delivery.acceptedAt,
      pickedUpAt: delivery.pickedUpAt,
      arrivedAt: delivery.arrivedAt,
      deliveredAt: delivery.deliveredAt,
      updatedAt: delivery.updatedAt,
    },
    { driverFirstName, driverVehicleType, estimatedMinutes },
  );

  // Legacy `delivery` shape for older clients + `shipment` for the shared contract.
  // Never include id, driverUserId, addresses, PIN, payment, or GPS.
  res.json({
    shipment,
    delivery: {
      trackingNumber: shipment.trackingNumber,
      status: delivery.status,
      mappedStatus: shipment.status,
      deliveryCity: shipment.deliveryCity,
      pickupCity: shipment.pickupCity,
      country: shipment.country,
      createdAt: delivery.createdAt,
      acceptedAt: delivery.acceptedAt,
      pickedUpAt: delivery.pickedUpAt,
      arrivedAt: delivery.arrivedAt,
      deliveredAt: delivery.deliveredAt,
      updatedAt: delivery.updatedAt,
      driverFirstName,
      driverVehicleType,
      estimatedMinutes,
      events: shipment.events,
    },
  });
});

// PATCH /api/delivery/:id/tip — buyer adds or updates driver tip
router.patch("/delivery/:id/tip", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  const { tipUsd } = req.body;

  if (tipUsd == null || isNaN(parseFloat(String(tipUsd)))) {
    res.status(400).json({ error: "tipUsd required" });
    return;
  }

  const tipNum = Math.max(0, parseFloat(parseFloat(String(tipUsd)).toFixed(2)));

  const [delivery] = await db
    .select({ id: deliveriesTable.id, buyerId: deliveriesTable.buyerId, status: deliveriesTable.status, driverUserId: deliveriesTable.driverUserId })
    .from(deliveriesTable)
    .where(eq(deliveriesTable.id, deliveryId))
    .limit(1);

  if (!delivery) { res.status(404).json({ error: "Delivery not found" }); return; }
  if (delivery.buyerId !== userId) { res.status(403).json({ error: "Only the buyer can update the tip" }); return; }
  if (delivery.status === "delivered" || delivery.status === "cancelled") {
    res.status(400).json({ error: "Cannot update tip on a completed delivery" });
    return;
  }

  await db
    .update(deliveriesTable)
    .set({ tipUsd: tipNum, updatedAt: new Date() })
    .where(eq(deliveriesTable.id, deliveryId));

  res.json({ success: true, tipUsd: tipNum });
});

// GET /api/delivery/buyer/active — buyer checks their most recent active delivery
router.get("/delivery/buyer/active", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;

  const [delivery] = await db
    .select({
      id: deliveriesTable.id,
      status: deliveriesTable.status,
      tipUsd: deliveriesTable.tipUsd,
      createdAt: deliveriesTable.createdAt,
      driverUserId: deliveriesTable.driverUserId,
    })
    .from(deliveriesTable)
    .leftJoin(transactionsTable, eq(deliveriesTable.transactionId, transactionsTable.id))
    .where(and(
      eq(deliveriesTable.buyerId, userId),
      or(
        and(
          isNull(deliveriesTable.transactionId),
          or(
            isNotNull(deliveriesTable.autopartsOrderId),
            isNotNull(deliveriesTable.wholesaleOrderId),
          ),
        ),
        notInArray(transactionsTable.orderStatus, ["cancelled", "return_refunded"]),
      ),
      or(sql`${deliveriesTable.status} <> 'waiting'`, autoPartsDispatchable()),
      sql`${deliveriesTable.status} IN ('waiting', 'accepted', 'picked_up', 'on_the_way')`,
    ))
    .orderBy(desc(deliveriesTable.createdAt))
    .limit(1);

  res.json({ delivery: delivery ?? null });
});

// GET /api/admin/delivery/list — admin sees all deliveries
router.get("/admin/delivery/list", requireAdmin, async (req, res): Promise<void> => {
  const reviewId = Number(req.query.reviewId);
  const country = typeof req.query.country === "string" ? req.query.country.trim() : "";
  const deliveries = await db
    .select({
      id: deliveriesTable.id,
      status: deliveriesTable.status,
      deliveryMethod: deliveriesTable.deliveryMethod,
      country: deliveriesTable.country,
      deliveryCity: deliveriesTable.deliveryCity,
      totalAmount: deliveriesTable.totalAmount,
      currency: deliveriesTable.currency,
      createdAt: deliveriesTable.createdAt,
      sellerName: usersTable.name,
      sellerId: deliveriesTable.sellerId,
      buyerId: deliveriesTable.buyerId,
      driverUserId: deliveriesTable.driverUserId,
      listingId: deliveriesTable.listingId,
      transactionId: deliveriesTable.transactionId,
      pickupPhotoUrl:  deliveriesTable.pickupPhotoUrl,
      dropoffPhotoUrl: deliveriesTable.dropoffPhotoUrl,
    })
    .from(deliveriesTable)
    .leftJoin(usersTable, eq(deliveriesTable.sellerId, usersTable.id))
    .where(and(operationalScopeWhere(req.user, deliveriesTable.country, deliveriesTable.deliveryCity), Number.isSafeInteger(reviewId) && reviewId > 0 ? eq(deliveriesTable.id, reviewId) : undefined, country && country !== "all" ? eq(deliveriesTable.country, country) : undefined))
    .orderBy(desc(deliveriesTable.createdAt))
    .limit(100);

  const { withDeliveryPreviews } = await import("../lib/adminPreviews");
  res.json({ deliveries: await withForceReviewInfo(await withDeliveryPreviews(deliveries)) });
});

// ─── Driver cancels an accepted delivery (before pickup) ───────────────────────
// POST /api/delivery/:id/driver-cancel
// Rules:
//   • Only the assigned driver can cancel
//   • Only allowed when status is "driver_assigned" (before pickup)
//   • Resets delivery to "waiting" so another driver can accept
//   • Driver loses the job but keeps any previously earned credits (none yet at this stage)
router.post("/delivery/:id/driver-cancel", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const deliveryId = parseInt(String(req.params.id), 10);
  if (isNaN(deliveryId)) { res.status(400).json({ error: "Invalid delivery id" }); return; }

  const [delivery] = await db
    .select()
    .from(deliveriesTable)
    .where(eq(deliveriesTable.id, deliveryId))
    .limit(1);

  if (!delivery) { res.status(404).json({ error: "Delivery not found" }); return; }
  if (delivery.driverUserId !== userId) { res.status(403).json({ error: "Pa livrezon ou sa" }); return; }

  // Locked once driver has the parcel
  const lockedStatuses = ["picked_up", "on_the_way", "arrived", "delivered"];
  if (lockedStatuses.includes(delivery.status)) {
    res.status(409).json({ error: "Ou deja pran kòmand lan. Ou pa kapab anile apre prise." }); return;
  }

  if (delivery.status !== "driver_assigned") {
    res.status(409).json({ error: "Livrezon sa pa nan etap kòrèk pou anile." }); return;
  }

  const now = new Date();

  // Reset delivery to waiting pool
  const [released] = await db
    .update(deliveriesTable)
    .set({
      status: "waiting",
      driverId: null,
      driverUserId: null,
      verificationCode: null,
      acceptedAt: null,
      updatedAt: now,
    } as any)
    .where(and(eq(deliveriesTable.id, deliveryId), eq(deliveriesTable.status, "driver_assigned"),
      eq(deliveriesTable.driverUserId, userId))).returning({ id: deliveriesTable.id });
  if (!released) {
    res.status(409).json({ error: "Delivery assignment already changed" });
    return;
  }

  // Notify buyer that the driver cancelled and order is back in the pool
  if (delivery.buyerId) {
    await safeNotify({
      referenceId: deliveryId,
      userId: delivery.buyerId,
      type: "driver_assigned",
      actorId: userId,
      message: "Chofe a anile livrezon an. Kòmand ou ap chèche yon nouvo chofe. Ou p ap peye anyen anplis.",
    }, req.log);
    await pushBoth(
      delivery.buyerId,
      "Flexa Market",
      "Chofè a anile livrezon an. N ap chèche yon nouvo chofè pou ou — ou p ap peye anyen anplis.",
      { deliveryId, type: "driver_cancelled" },
    );
  }

  req.log.info({ deliveryId, driverUserId: userId }, "Driver cancelled delivery — reset to waiting");
  res.json({ ok: true, message: "Livrezon kansele. Li retounen nan pool pou yon lòt chofe." });
});

export default router;

// Mirror a verified delivery/return without releasing escrow or initiating a refund here.
async function syncAutoPartsDelivery(tx: Pick<typeof db, "update">, delivery: typeof deliveriesTable.$inferSelect, status: "delivered" | "returned") {
  if (!delivery.autopartsOrderId) return;
  const o = autopartsOrdersTable;
  await tx.update(o).set({
    status, updatedAt: new Date(),
    ...(status === "delivered" ? { deliveredAt: new Date() } : {}),
  }).where(and(eq(o.id, delivery.autopartsOrderId), eq(o.deliveryId, delivery.id),
    eq(o.fulfillmentMode, "livrezon"), eq(o.paymentStatus, "paid"),
    inArray(o.status, ["preparing", "ready_for_fulfillment", "out_for_delivery"])));
}


// Apply the same rule to offer lists and the conditional assignment UPDATE.
// The pair check also protects old waiting rows created before package readiness.
function autoPartsDispatchable() {
  const d = deliveriesTable;
  const o = autopartsOrdersTable;
  return sql`(${d.autopartsOrderId} is null or (
    ${d.packageReady} is true and (${d.autopartsOrderId}, ${d.id}) in (
      select ${o.id}, ${o.deliveryId} from ${o}
      where ${o.paymentStatus} = 'paid' and ${o.status} = 'ready_for_fulfillment'
        and ${o.fulfillmentMode} = 'livrezon'
    )
  ))`;
}
