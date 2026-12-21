import {identityLimit,requireCentralCapture,moduleDocument,moduleReview,reviewer} from "../lib/identityReviewAccess";
/**
 * Centralized seller identity + optional international business documents.
 * Used by Flexa Wholesale and Flexa Autoparts. Reuses Market KYC when approved.
 */
import { Router } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  sellerIdentityProfilesTable,
  internationalBusinessDocumentTypesTable,
  sellerBusinessDocumentsTable,
  servicesBusinessesTable,
} from "@workspace/db";
import { requireAuth, requireSuperAdmin } from "../middlewares/auth";
import {
  docsForCountry,
  INTERNATIONAL_BUSINESS_DOC_SEEDS,
  localizedDocExplanation,
  localizedDocLabel,
  normalizeCountryToIso,
  GENERIC_OPTIONAL_BUSINESS_DOC,
} from "../lib/internationalBusinessDocs";
import {
  publicSellerProfile,
  sellerDocUpload,
  serveSellerPrivateDocument,
  uploadSellerPrivateDoc,
  validateDateOfBirth,
} from "../lib/sellerVerificationDocs";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import { normalizeServicesDomain, servicesRequiresPhysicalPresence } from "../lib/servicesDomain";

const router = Router();


async function ensureIntlDocSeeds(): Promise<void> {
  for (const row of INTERNATIONAL_BUSINESS_DOC_SEEDS) {
    await db.execute(sql`
      INSERT INTO international_business_document_types (
        country_code, country_name, document_key, official_name,
        name_en, name_fr, name_ht, name_es,
        explanation_en, explanation_fr, explanation_ht, explanation_es,
        optional, legally_required, enabled, sort_order, notes
      ) VALUES (
        ${row.countryCode}, ${row.countryName}, ${row.documentKey}, ${row.officialName},
        ${row.nameEn}, ${row.nameFr}, ${row.nameHt}, ${row.nameEs},
        ${row.explanationEn}, ${row.explanationFr}, ${row.explanationHt}, ${row.explanationEs},
        true, false, true, ${row.sortOrder}, ${row.notes || ""}
      )
      ON CONFLICT (country_code, document_key) DO NOTHING
    `);
  }
}

async function marketKycApproved(userId: number): Promise<{
  approved: boolean;
  documentType: string | null;
}> {
  const [row] = await db
    .select({
      kycStatus: sql<string>`CASE WHEN kyc_status='approved' AND (kyc_expires_at<=now() OR (kyc_country IS NOT NULL AND kyc_country IS DISTINCT FROM country)) THEN 'expired' ELSE kyc_status END`,
      kycDocumentType: sql<string>`kyc_document_type`,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  return {
    approved: (row?.kycStatus || "") === "approved",
    documentType: row?.kycDocumentType || null,
  };
}

function missingRequired(input: {
  legalFullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  countryOfResidence: string;
  tradeName: string;
  businessAddress: string;
  latitude: number | null;
  longitude: number | null;
  idDocumentType: string;
  hasId: boolean;
  hasSelfie: boolean;
  termsAccepted: boolean;
  commercialConfirmed: boolean;
  phoneVerified: boolean;
  emailPresent: boolean;
  /** When false (digital-only services), skip shop address + GPS. */
  requirePhysicalPresence?: boolean;
}): string[] {
  const missing: string[] = [];
  const needPhysical = input.requirePhysicalPresence !== false;
  if (input.legalFullName.trim().length < 2) missing.push("legalFullName");
  if (!input.dateOfBirth) missing.push("dateOfBirth");
  else {
    const dobCheck = validateDateOfBirth(input.dateOfBirth, 18);
    if (dobCheck === "invalid") missing.push("dateOfBirth");
    else if (dobCheck === "future") missing.push("dateOfBirthFuture");
    else if (dobCheck === "underage") missing.push("minimumAge18");
  }
  if (!input.phone.trim()) missing.push("phone");
  if (!input.phoneVerified) missing.push("phoneVerified");
  if (!input.email.trim() || !input.emailPresent) missing.push("emailVerified");
  if (!input.countryOfResidence.trim()) missing.push("countryOfResidence");
  if (input.tradeName.trim().length < 2) missing.push("tradeName");
  if (needPhysical) {
    if (input.businessAddress.trim().length < 3) missing.push("businessAddress");
    if (
      input.latitude == null ||
      input.longitude == null ||
      !Number.isFinite(input.latitude) ||
      !Number.isFinite(input.longitude)
    ) {
      missing.push("gpsLocation");
    }
  }
  if (!["national_id", "passport", "driving_license"].includes(input.idDocumentType)) {
    missing.push("idDocumentType");
  }
  if (!input.hasId) missing.push("idDocument");
  if (!input.hasSelfie) missing.push("selfie");
  if (!input.termsAccepted) missing.push("termsAccepted");
  if (!input.commercialConfirmed) missing.push("commercialActivityConfirmed");
  return missing;
}

/** GET /seller-verification/status?module=wholesale|autoparts */
router.get("/seller-verification/status", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const module = String(req.query.module || "wholesale").trim() || "wholesale";
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const [profile] = await db
    .select()
    .from(sellerIdentityProfilesTable)
    .where(eq(sellerIdentityProfilesTable.userId, userId))
    .limit(1);
  const kyc = await marketKycApproved(userId);
  const prior = await userHasVerifiedIdentity(userId);
  const docs = profile
    ? await db
        .select()
        .from(sellerBusinessDocumentsTable)
        .where(
          and(
            eq(sellerBusinessDocumentsTable.profileId, profile.id),
            eq(sellerBusinessDocumentsTable.module, module),
          ),
        )
        .orderBy(desc(sellerBusinessDocumentsTable.createdAt))
    : [];

  // Module badges: never grant Business Verified from personal identity alone.
  let warehouseVerified = false;
  let storeVerified = false;
  if (module === "wholesale") {
    const wh = await db.execute(sql`
      SELECT COUNT(*)::int AS c FROM wholesale_warehouses
      WHERE seller_id = ${userId} AND verification_status = 'verified'
    `);
    const whRow = (wh as any).rows?.[0] ?? (Array.isArray(wh) ? (wh as any[])[0] : null);
    warehouseVerified = Number(whRow?.c || 0) > 0;
  }
  if (module === "autoparts") {
    const st = await db.execute(sql`
      SELECT COUNT(*)::int AS c FROM autoparts_stores
      WHERE owner_id = ${userId} AND verified = true AND status = 'approved'
    `);
    const stRow = (st as any).rows?.[0] ?? (Array.isArray(st) ? (st as any[])[0] : null);
    storeVerified = Number(stRow?.c || 0) > 0;
  }

  const identityVerified = prior.ok && profile?.identityStatus === "verified";
  // Market KYC alone can satisfy identity when profile reused it, but badge only
  // shows Identity Verified after profile identityStatus is verified (or KYC reuse auto-approve).
  const businessVerified = profile?.businessStatus === "verified";

  let requirePhysicalPresence = true;
  let serviceDomain: string | null = null;
  if (module === "services") {
    const owned = await db
      .select({
        id: servicesBusinessesTable.id,
        serviceDomain: servicesBusinessesTable.serviceDomain,
        identityStatus: servicesBusinessesTable.identityStatus,
      })
      .from(servicesBusinessesTable)
      .where(eq(servicesBusinessesTable.ownerId, userId));
    if (owned.length) {
      const domains = owned.map((b: { serviceDomain: string | null }) =>
        normalizeServicesDomain(b.serviceDomain),
      );
      const allDigital = domains.every((d: string) => d === "digital");
      const anyLocalOrBoth = domains.some((d: string) => d === "local" || d === "both");
      requirePhysicalPresence = anyLocalOrBoth || !allDigital;
      serviceDomain = allDigital
        ? "digital"
        : domains.some((d: string) => d === "both") || (domains.includes("local") && domains.includes("digital"))
          ? "both"
          : domains.includes("digital")
            ? "digital"
            : "local";
      // Restaurant (or any prior) identity already verified — mark Services businesses once.
      if (prior.ok) {
        const pending = owned.filter(
          (b: { identityStatus: string | null }) => String(b.identityStatus || "") !== "verified",
        );
        if (pending.length) {
          await db
            .update(servicesBusinessesTable)
            .set({
              identityStatus: "verified",
              identityRejectionReason: null,
              updatedAt: new Date(),
            })
            .where(eq(servicesBusinessesTable.ownerId, userId));
        }
      }
    } else {
      requirePhysicalPresence = true;
      serviceDomain = null;
    }
  }

  res.json({
    profile: publicSellerProfile(profile),
    marketKyc: {
      approved: kyc.approved,
      documentType: kyc.documentType,
      // Reuse when Market KYC or any other module identity is already verified.
      canReuse: prior.ok,
    },
    priorIdentity: {
      ok: prior.ok,
      source: prior.source,
      canReuse: prior.ok,
    },
    account: {
      phone: user.phone,
      phoneVerified: !!user.isPhoneVerified,
      email: user.email,
      // Email accounts are treated as verified when present on the authenticated user.
      emailVerified: !!user.email,
      country: user.country,
      dateOfBirth: user.dateOfBirth,
      eulaAccepted: !!user.eulaAcceptedAt,
      latitude: user.latitude,
      longitude: user.longitude,
    },
    // Services digital onboarding: clients skip GPS / shop address when false.
    requirePhysicalPresence,
    serviceDomain,
    businessDocuments: docs.map((d) => ({
      id: d.id,
      documentKey: d.documentKey,
      documentLabel: d.documentLabel,
      countryCode: d.countryCode,
      status: d.status,
      module: d.module,
      createdAt: d.createdAt.toISOString(),
      // Never return storageKey
    })),
    badges: {
      identityVerified: !!identityVerified || prior.ok,
      businessVerified: !!businessVerified,
      warehouseVerified,
      storeVerified,
    },
  });
});

/** GET /seller-verification/business-docs?country=Haiti&lang=en */
router.get("/seller-verification/business-docs", requireAuth, async (req, res): Promise<void> => {
  await ensureIntlDocSeeds().catch(() => undefined);
  const country = String(req.query.country || "").trim();
  const lang = String(req.query.lang || "en").trim();
  const iso = normalizeCountryToIso(country) || (country.length === 2 ? country.toUpperCase() : null);

  let rows: Array<typeof internationalBusinessDocumentTypesTable.$inferSelect> = [];
  if (iso) {
    rows = await db
      .select()
      .from(internationalBusinessDocumentTypesTable)
      .where(
        and(
          eq(internationalBusinessDocumentTypesTable.countryCode, iso),
          eq(internationalBusinessDocumentTypesTable.enabled, true),
        ),
      )
      .orderBy(internationalBusinessDocumentTypesTable.sortOrder);
  }

  const seeds = rows.length
    ? rows.map((r) => ({
        countryCode: r.countryCode,
        countryName: r.countryName,
        documentKey: r.documentKey,
        officialName: r.officialName,
        nameEn: r.nameEn,
        nameFr: r.nameFr,
        nameHt: r.nameHt,
        nameEs: r.nameEs,
        explanationEn: r.explanationEn,
        explanationFr: r.explanationFr,
        explanationHt: r.explanationHt,
        explanationEs: r.explanationEs,
        optional: r.optional,
        legallyRequired: r.legallyRequired,
        acceptedMimeTypes: r.acceptedMimeTypes,
        sortOrder: r.sortOrder,
      }))
    : docsForCountry(country || "XX").map((d) => ({
        ...d,
        optional: true,
        legallyRequired: false,
        acceptedMimeTypes: "image/jpeg,image/png,application/pdf",
      }));

  res.json({
    countryCode: iso || GENERIC_OPTIONAL_BUSINESS_DOC.countryCode,
    documents: seeds.map((d) => ({
      ...d,
      label: localizedDocLabel(d, lang),
      explanation: localizedDocExplanation(d, lang),
      optionalLabel: "Optional",
    })),
    entityTypes: [
      { value: "individual", label: "Individual Seller" },
      { value: "registered_business", label: "Registered Business" },
    ],
    note:
      "Business documents are optional for Flexa sellers unless Super Admin marks a document as legally required. Individual Sellers are never required to form an LLC.",
  });
});

/** POST /seller-verification/submit — identity (required) + optional business skip */
router.post(
  "/seller-verification/submit",
  requireAuth,
  identityLimit,requireCentralCapture,
  sellerDocUpload.fields([
    { name: "idDocument", maxCount: 1 },
    { name: "selfie", maxCount: 1 },
    { name: "businessDocument", maxCount: 1 },
  ]),
  async (req, res): Promise<void> => {
    const userId = req.userId!;
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const body = req.body ?? {};
    const entityType = String(body.entityType || "individual").trim();
    if (!["individual", "registered_business"].includes(entityType)) {
      res.status(400).json({ error: "entityType must be individual or registered_business" });
      return;
    }

    const legalFullName = String(body.legalFullName || user.name || "").trim().slice(0, 160);
    const dateOfBirth = String(body.dateOfBirth || user.dateOfBirth || "").trim();
    const phone = String(body.phone || user.phone || "").trim().slice(0, 40);
    const email = String(body.email || user.email || "").trim().slice(0, 160);
    const countryOfResidence = String(body.countryOfResidence || user.country || "").trim().slice(0, 80);
    const countryCode =
      normalizeCountryToIso(String(body.countryCode || countryOfResidence)) ||
      normalizeCountryToIso(countryOfResidence) ||
      "XX";
    const tradeName = String(body.tradeName || "").trim().slice(0, 160);
    const businessAddress = String(body.businessAddress || "").trim().slice(0, 320);
    // Never invent GPS from account location for digital; only use explicit body coords.
    const latitude =
      body.latitude != null && body.latitude !== "" ? Number(body.latitude) : null;
    const longitude =
      body.longitude != null && body.longitude !== "" ? Number(body.longitude) : null;
    const idDocumentType = String(body.idDocumentType || "national_id").trim();
    const termsAccepted = body.termsAccepted === "true" || body.termsAccepted === true;
    const commercialConfirmed =
      body.commercialActivityConfirmed === "true" || body.commercialActivityConfirmed === true;
    const skipBusinessDocs = body.skipBusinessDocs === "true" || body.skipBusinessDocs === true;
    const module = String(body.module || "wholesale").trim() || "wholesale";
    const businessDocumentKey = String(body.businessDocumentKey || "").trim();

    const kyc = await marketKycApproved(userId);
    const prior = await userHasVerifiedIdentity(userId);
    const files = req.files as { [k: string]: Express.Multer.File[] } | undefined;
    const idFile = files?.idDocument?.[0];
    const selfieFile = files?.selfie?.[0];
    const bizFile = files?.businessDocument?.[0];

    // Digital-only Flexa Services: no physical shop address / GPS required.
    let requirePhysicalPresence = true;
    let servicesDomainHint = normalizeServicesDomain(body.serviceDomain || body.domain || "");
    if (module === "services") {
      const owned = await db
        .select({
          id: servicesBusinessesTable.id,
          serviceDomain: servicesBusinessesTable.serviceDomain,
        })
        .from(servicesBusinessesTable)
        .where(eq(servicesBusinessesTable.ownerId, userId));
      if (owned.length) {
        const domains = owned.map((b: { serviceDomain: string | null }) =>
          normalizeServicesDomain(b.serviceDomain),
        );
        const allDigital = domains.every((d: string) => d === "digital");
        const anyLocalOrBoth = domains.some((d: string) => d === "local" || d === "both");
        requirePhysicalPresence = anyLocalOrBoth || !allDigital;
        if (allDigital) servicesDomainHint = "digital";
        else if (domains.some((d: string) => d === "both") || (domains.includes("local") && domains.includes("digital"))) {
          servicesDomainHint = "both";
        } else if (domains.includes("local")) servicesDomainHint = "local";
      } else {
        requirePhysicalPresence = servicesRequiresPhysicalPresence(servicesDomainHint);
      }
    } else if (body.serviceDomain != null || body.domain != null) {
      requirePhysicalPresence = servicesRequiresPhysicalPresence(servicesDomainHint);
    }

    let idKey: string | null = null;
    let selfieKey: string | null = null;
    let reused = false;

    if (prior.ok) {
      reused = true;
      const reuseTag = prior.source === "market_kyc" ? "reused-market-kyc" : `reused-${prior.source || "prior"}-identity`;
      idKey = `seller-idv/${userId}/${reuseTag}`;
      selfieKey = `seller-idv/${userId}/${reuseTag}-selfie`;
    } else {
      if (idFile) {
        const up = await uploadSellerPrivateDoc(userId, idFile.buffer, idFile.mimetype, "id");
        idKey = up.key;
      }
      if (selfieFile) {
        const up = await uploadSellerPrivateDoc(userId, selfieFile.buffer, selfieFile.mimetype, "selfie");
        selfieKey = up.key;
      }
    }

    const latNum = Number.isFinite(latitude as number) ? (latitude as number) : null;
    const lngNum = Number.isFinite(longitude as number) ? (longitude as number) : null;

    const missing = missingRequired({
      legalFullName,
      dateOfBirth,
      phone,
      email,
      countryOfResidence,
      tradeName,
      businessAddress,
      latitude: latNum,
      longitude: lngNum,
      idDocumentType: reused ? kyc.documentType || idDocumentType : idDocumentType,
      hasId: !!idKey || (reused && (prior.ok)),
      hasSelfie: !!selfieKey || (reused && (prior.ok)),
      termsAccepted,
      commercialConfirmed,
      phoneVerified: !!user.isPhoneVerified,
      emailPresent: !!user.email,
      requirePhysicalPresence,
    });

    if (missing.length) {
      res.status(400).json({
        error: "Required identity fields incomplete",
        missing,
        submitEnabled: false,
        requirePhysicalPresence,
        serviceDomain: module === "services" ? servicesDomainHint : undefined,
      });
      return;
    }

    // Auto-approve when any prior module identity is already verified.
    // Fresh uploads without prior verification go to manual review —
    // never treat a photo/Gemini alone as proof.
    const identityStatus = reused && prior.ok ? "verified" : "pending_review";

    const [existing] = await db
      .select()
      .from(sellerIdentityProfilesTable)
      .where(eq(sellerIdentityProfilesTable.userId, userId))
      .limit(1);

    const now = new Date();
    const values = {
      userId,
      entityType,
      legalFullName,
      dateOfBirth,
      phone,
      email,
      countryOfResidence,
      countryCode,
      tradeName,
      businessAddress,
      latitude: latNum,
      longitude: lngNum,
      idDocumentType: reused ? kyc.documentType || idDocumentType : idDocumentType,
      idDocumentKey: idKey,
      selfieKey,
      reusedMarketKyc: reused,
      termsAcceptedAt: now,
      commercialActivityConfirmedAt: now,
      identityStatus,
      identityRejectionReason: null as string | null,
      identityReviewedBy: identityStatus === "verified" ? userId : null,
      identityReviewedAt: identityStatus === "verified" ? now : null,
      businessStatus: skipBusinessDocs
        ? entityType === "individual"
          ? "skipped"
          : "skipped"
        : entityType === "individual"
          ? "not_applicable"
          : "pending_review",
      businessSkippedAt: skipBusinessDocs ? now : null,
      updatedAt: now,
    };

    let profileId: number;
    if (existing) {
      const [updated] = await db
        .update(sellerIdentityProfilesTable)
        .set(values)
        .where(eq(sellerIdentityProfilesTable.id, existing.id))
        .returning();
      profileId = updated.id;
    } else {
      const [created] = await db.insert(sellerIdentityProfilesTable).values(values).returning();
      profileId = created.id;
    }

    // Optional business document upload (never blocks identity).
    if (bizFile && businessDocumentKey && !skipBusinessDocs) {
      const up = await uploadSellerPrivateDoc(userId, bizFile.buffer, bizFile.mimetype, "business");
      if (up.key) {
        const catalog = docsForCountry(countryCode);
        const match = catalog.find((d) => d.documentKey === businessDocumentKey);
        await db.insert(sellerBusinessDocumentsTable).values({
          userId,
          profileId,
          module,
          countryCode,
          documentKey: businessDocumentKey,
          documentLabel: match?.officialName || "Business Registration Document (Optional)",
          storageKey: up.key,
          status: "pending",
        });
        await db
          .update(sellerIdentityProfilesTable)
          .set({ businessStatus: "pending_review", businessSkippedAt: null, updatedAt: new Date() })
          .where(eq(sellerIdentityProfilesTable.id, profileId));
      }
    }

    const [profile] = await db
      .select()
      .from(sellerIdentityProfilesTable)
      .where(eq(sellerIdentityProfilesTable.id, profileId))
      .limit(1);

    // Keep Flexa Services businesses in sync with the central identity profile.
    // Activation / publish remains separate from identityStatus.
    if (module === "services") {
      const servicesIdentityStatus =
        identityStatus === "verified" ? "verified" : "pending_review";
      await db
        .update(servicesBusinessesTable)
        .set({
          identityStatus: servicesIdentityStatus,
          identityRejectionReason: null,
          updatedAt: new Date(),
        })
        .where(eq(servicesBusinessesTable.ownerId, userId));
    }

    res.status(201).json({
      ok: true,
      profile: publicSellerProfile(profile),
      autoApprovedIdentity: identityStatus === "verified",
      requirePhysicalPresence,
      serviceDomain: module === "services" ? servicesDomainHint : undefined,
      message:
        identityStatus === "verified"
          ? "Identity verified using your existing Flexa verification."
          : "Identity submitted for review. Business documents remain optional.",
    });
  },
);

/** POST /seller-verification/business-docs/skip */
router.post("/seller-verification/business-docs/skip", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const [profile] = await db
    .select()
    .from(sellerIdentityProfilesTable)
    .where(eq(sellerIdentityProfilesTable.userId, userId))
    .limit(1);
  if (!profile) {
    res.status(404).json({ error: "Complete identity verification first" });
    return;
  }
  const [updated] = await db
    .update(sellerIdentityProfilesTable)
    .set({
      businessStatus: "skipped",
      businessSkippedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(sellerIdentityProfilesTable.id, profile.id))
    .returning();
  res.json({ ok: true, profile: publicSellerProfile(updated) });
});

router.get("/seller-verification/documents/file", requireAuth, ...moduleReview,moduleDocument, serveSellerPrivateDocument);

/** ─── Super Admin: International Business Document Settings ─────────────── */

router.get("/admin/international-business-documents", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  await ensureIntlDocSeeds().catch(() => undefined);
  const country = String(req.query.country || "").trim();
  const iso = normalizeCountryToIso(country);
  const rows = iso
    ? await db
        .select()
        .from(internationalBusinessDocumentTypesTable)
        .where(eq(internationalBusinessDocumentTypesTable.countryCode, iso))
        .orderBy(internationalBusinessDocumentTypesTable.sortOrder)
    : await db
        .select()
        .from(internationalBusinessDocumentTypesTable)
        .orderBy(
          internationalBusinessDocumentTypesTable.countryCode,
          internationalBusinessDocumentTypesTable.sortOrder,
        );
  res.json({ documents: rows });
});

router.post("/admin/international-business-documents", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const body = req.body ?? {};
  const countryCode = normalizeCountryToIso(String(body.countryCode || "")) || String(body.countryCode || "").toUpperCase();
  const documentKey = String(body.documentKey || "").trim().slice(0, 80);
  if (!countryCode || !documentKey || !body.officialName || !body.nameEn) {
    res.status(400).json({ error: "countryCode, documentKey, officialName, nameEn required" });
    return;
  }
  const [row] = await db
    .insert(internationalBusinessDocumentTypesTable)
    .values({
      countryCode,
      countryName: String(body.countryName || countryCode).slice(0, 80),
      documentKey,
      officialName: String(body.officialName).slice(0, 200),
      nameEn: String(body.nameEn).slice(0, 200),
      nameFr: String(body.nameFr || "").slice(0, 200),
      nameHt: String(body.nameHt || "").slice(0, 200),
      nameEs: String(body.nameEs || "").slice(0, 200),
      explanationEn: String(body.explanationEn || "").slice(0, 500),
      explanationFr: String(body.explanationFr || "").slice(0, 500),
      explanationHt: String(body.explanationHt || "").slice(0, 500),
      explanationEs: String(body.explanationEs || "").slice(0, 500),
      acceptedMimeTypes: String(body.acceptedMimeTypes || "image/jpeg,image/png,application/pdf"),
      optional: body.optional !== false,
      legallyRequired: !!body.legallyRequired,
      enabled: body.enabled !== false,
      sortOrder: Number(body.sortOrder) || 0,
      notes: String(body.notes || "").slice(0, 500),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) {
    res.status(409).json({ error: "Document type already exists for this country" });
    return;
  }
  res.status(201).json({ document: row });
});

router.patch("/admin/international-business-documents/:id", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const body = req.body ?? {};
  const patch: Partial<typeof internationalBusinessDocumentTypesTable.$inferInsert> = { updatedAt: new Date() };
  for (const key of [
    "countryName",
    "officialName",
    "nameEn",
    "nameFr",
    "nameHt",
    "nameEs",
    "explanationEn",
    "explanationFr",
    "explanationHt",
    "explanationEs",
    "acceptedMimeTypes",
    "notes",
  ] as const) {
    if (body[key] != null) (patch as any)[key] = String(body[key]);
  }
  if (body.optional != null) patch.optional = !!body.optional;
  if (body.legallyRequired != null) patch.legallyRequired = !!body.legallyRequired;
  if (body.enabled != null) patch.enabled = !!body.enabled;
  if (body.sortOrder != null) patch.sortOrder = Number(body.sortOrder) || 0;

  const [updated] = await db
    .update(internationalBusinessDocumentTypesTable)
    .set(patch)
    .where(eq(internationalBusinessDocumentTypesTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({ document: updated });
});

/** Admin review queue for seller identities needing extra verification */
router.get("/admin/seller-identity/pending", requireAuth, requireSuperAdmin, reviewer, async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(sellerIdentityProfilesTable)
    .where(eq(sellerIdentityProfilesTable.identityStatus, "pending_review"))
    .orderBy(desc(sellerIdentityProfilesTable.createdAt))
    .limit(100);
  res.json({ profiles: rows.map(publicSellerProfile) });
});

router.patch("/admin/seller-identity/:id/decide", requireAuth, requireSuperAdmin, ...moduleReview, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || "").trim();
  const allowed = ["verified", "rejected", "additional_information_required"];
  if (!allowed.includes(decision)) {
    res.status(400).json({
      error: "decision must be verified, rejected, or additional_information_required",
    });
    return;
  }
  if(decision!=="verified" && (typeof req.body?.reason!=="string" || !req.body.reason.trim())){res.sendStatus(400);return;}
  const reason =
    decision === "verified"
      ? null
      : String(req.body?.reason || (decision === "rejected" ? "Rejected" : "Additional information required")).slice(
          0,
          500,
        );
  const [updated] = await db
    .update(sellerIdentityProfilesTable)
    .set({
      identityStatus: decision,
      identityRejectionReason: reason,
      identityReviewedBy: req.userId!,
      identityReviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(sellerIdentityProfilesTable.id, id),eq(sellerIdentityProfilesTable.identityStatus,"pending_review"),sql`${sellerIdentityProfilesTable.userId} <> ${req.userId}`))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  // Mirror decision onto owned Flexa Services businesses (identity ≠ activation).
  const servicesStatus =
    decision === "verified"
      ? "verified"
      : decision === "additional_information_required"
        ? "additional_information_required"
        : "rejected";
  await db
    .update(servicesBusinessesTable)
    .set({
      identityStatus: servicesStatus,
      identityRejectionReason: reason,
      updatedAt: new Date(),
    })
    .where(eq(servicesBusinessesTable.ownerId, updated.userId));
  res.json({ profile: publicSellerProfile(updated) });
});

router.patch("/admin/seller-business-documents/:id/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || "").trim();
  if (!["verified", "rejected"].includes(decision)) {
    res.status(400).json({ error: "decision must be verified or rejected" });
    return;
  }
  const [doc] = await db
    .update(sellerBusinessDocumentsTable)
    .set({
      status: decision,
      rejectionReason: decision === "rejected" ? String(req.body?.reason || "Rejected").slice(0, 500) : null,
      verifiedBy: req.userId!,
      verifiedAt: decision === "verified" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(sellerBusinessDocumentsTable.id, id))
    .returning();
  if (!doc) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (decision === "verified") {
    await db
      .update(sellerIdentityProfilesTable)
      .set({ businessStatus: "verified", updatedAt: new Date() })
      .where(eq(sellerIdentityProfilesTable.id, doc.profileId));
  }
  res.json({
    document: {
      id: doc.id,
      status: doc.status,
      documentKey: doc.documentKey,
      documentLabel: doc.documentLabel,
    },
  });
});

export default router;
