/**
 * Centralized seller/provider identity + optional international business documents.
 * Used by Flexa Wholesale, Autoparts, Services (incl. Digital), and Beauty.
 * Reuses Market KYC when approved. One identity profile per user — no duplicate ID uploads.
 */
import { Router } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  sellerIdentityProfilesTable,
  internationalBusinessDocumentTypesTable,
  sellerBusinessDocumentsTable,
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
  yearsOld,
} from "../lib/sellerVerificationDocs";

const router = Router();

const SELLER_MODULES = new Set(["wholesale", "autoparts", "services", "beauty"]);

function normalizeSellerModule(raw: unknown): string {
  const m = String(raw || "wholesale").trim().toLowerCase() || "wholesale";
  return SELLER_MODULES.has(m) ? m : "wholesale";
}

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
  documentUrl: string | null;
  selfieUrl: string | null;
}> {
  const [row] = await db
    .select({
      kycStatus: sql<string>`kyc_status`,
      kycDocumentType: sql<string>`kyc_document_type`,
      kycDocumentUrl: sql<string>`kyc_document_url`,
      kycSelfieUrl: sql<string>`kyc_selfie_url`,
    })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  return {
    approved: (row?.kycStatus || "") === "approved",
    documentType: row?.kycDocumentType || null,
    documentUrl: row?.kycDocumentUrl || null,
    selfieUrl: row?.kycSelfieUrl || null,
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
}): string[] {
  const missing: string[] = [];
  if (input.legalFullName.trim().length < 2) missing.push("legalFullName");
  if (!input.dateOfBirth) missing.push("dateOfBirth");
  else {
    const age = yearsOld(input.dateOfBirth);
    if (age == null) missing.push("dateOfBirth");
    else if (age < 18) missing.push("minimumAge18");
  }
  if (!input.phone.trim()) missing.push("phone");
  if (!input.phoneVerified) missing.push("phoneVerified");
  if (!input.email.trim() || !input.emailPresent) missing.push("emailVerified");
  if (!input.countryOfResidence.trim()) missing.push("countryOfResidence");
  if (input.tradeName.trim().length < 2) missing.push("tradeName");
  if (input.businessAddress.trim().length < 3) missing.push("businessAddress");
  if (input.latitude == null || input.longitude == null || !Number.isFinite(input.latitude) || !Number.isFinite(input.longitude)) {
    missing.push("gpsLocation");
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

/** GET /seller-verification/status?module=wholesale|autoparts|services|beauty */
router.get("/seller-verification/status", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const module = normalizeSellerModule(req.query.module);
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
  let providerVerified = false;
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
  if (module === "services") {
    const sv = await db.execute(sql`
      SELECT COUNT(*)::int AS c FROM services_businesses
      WHERE owner_id = ${userId} AND status = 'approved'
    `);
    const svRow = (sv as any).rows?.[0] ?? (Array.isArray(sv) ? (sv as any[])[0] : null);
    providerVerified = Number(svRow?.c || 0) > 0;
  }
  if (module === "beauty") {
    const bv = await db.execute(sql`
      SELECT COUNT(*)::int AS c FROM beauty_businesses
      WHERE owner_id = ${userId} AND status = 'approved'
    `);
    const bvRow = (bv as any).rows?.[0] ?? (Array.isArray(bv) ? (bv as any[])[0] : null);
    providerVerified = Number(bvRow?.c || 0) > 0;
  }

  const identityVerified = profile?.identityStatus === "verified";
  // Market KYC alone can satisfy identity when profile reused it, but badge only
  // shows Identity Verified after profile identityStatus is verified (or KYC reuse auto-approve).
  const businessVerified = profile?.businessStatus === "verified";

  res.json({
    module,
    profile: publicSellerProfile(profile),
    marketKyc: {
      approved: kyc.approved,
      documentType: kyc.documentType,
      canReuse: kyc.approved,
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
      identityVerified: !!identityVerified,
      businessVerified: !!businessVerified,
      warehouseVerified,
      storeVerified,
      providerVerified,
    },
    // Activation gate for sellers/providers — optional commercial docs never block this.
    activation: {
      identityRequired: true,
      identitySatisfied: !!identityVerified,
      commercialDocumentsOptional: true,
      canActivate: !!identityVerified,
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
    const latitude = body.latitude != null && body.latitude !== "" ? Number(body.latitude) : user.latitude;
    const longitude = body.longitude != null && body.longitude !== "" ? Number(body.longitude) : user.longitude;
    const idDocumentType = String(body.idDocumentType || "national_id").trim();
    const reuseMarketKyc = body.reuseMarketKyc === "true" || body.reuseMarketKyc === true;
    const termsAccepted = body.termsAccepted === "true" || body.termsAccepted === true;
    const commercialConfirmed =
      body.commercialActivityConfirmed === "true" || body.commercialActivityConfirmed === true;
    const skipBusinessDocs = body.skipBusinessDocs === "true" || body.skipBusinessDocs === true;
    const module = normalizeSellerModule(body.module);
    const businessDocumentKey = String(body.businessDocumentKey || "").trim();

    const kyc = await marketKycApproved(userId);
    const files = req.files as { [k: string]: Express.Multer.File[] } | undefined;
    const idFile = files?.idDocument?.[0];
    const selfieFile = files?.selfie?.[0];
    const bizFile = files?.businessDocument?.[0];

    let idKey: string | null = null;
    let selfieKey: string | null = null;
    let reused = false;

    if (reuseMarketKyc && kyc.approved) {
      reused = true;
      idKey = `seller-idv/${userId}/reused-market-kyc`;
      selfieKey = `seller-idv/${userId}/reused-market-kyc-selfie`;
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
      hasId: !!idKey || (reused && !!kyc.documentUrl),
      hasSelfie: !!selfieKey || (reused && !!kyc.selfieUrl),
      termsAccepted,
      commercialConfirmed,
      phoneVerified: !!user.isPhoneVerified,
      emailPresent: !!user.email,
    });

    if (missing.length) {
      res.status(400).json({
        error: "Required identity fields incomplete",
        missing,
        submitEnabled: false,
      });
      return;
    }

    // Auto-approve identity only when Market KYC is already approved (trusted prior verification).
    // Fresh uploads without KYC go to manual review — never treat a photo/Gemini alone as proof.
    const identityStatus = reused && kyc.approved ? "verified" : "pending_review";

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

    // Bridge: keep module business rows in sync with the centralized identity profile
    // so Services / Beauty activation gates see the same verification status.
    if (identityStatus === "verified" || identityStatus === "pending_review") {
      await db.execute(sql`
        UPDATE services_businesses
        SET identity_status = ${identityStatus}, updated_at = NOW()
        WHERE owner_id = ${userId}
          AND identity_status IS DISTINCT FROM 'verified'
      `).catch(() => undefined);
      await db.execute(sql`
        UPDATE beauty_businesses
        SET identity_status = ${identityStatus}, updated_at = NOW()
        WHERE owner_id = ${userId}
          AND identity_status IS DISTINCT FROM 'verified'
      `).catch(() => undefined);
    }

    res.status(201).json({
      ok: true,
      profile: publicSellerProfile(profile),
      autoApprovedIdentity: identityStatus === "verified",
      message:
        identityStatus === "verified"
          ? "Identity verified using your approved Flexa Market KYC."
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

router.get("/seller-verification/documents/file", requireAuth, serveSellerPrivateDocument);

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
router.get("/admin/seller-identity/pending", requireAuth, requireSuperAdmin, async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(sellerIdentityProfilesTable)
    .where(eq(sellerIdentityProfilesTable.identityStatus, "pending_review"))
    .orderBy(desc(sellerIdentityProfilesTable.createdAt))
    .limit(100);
  res.json({ profiles: rows.map(publicSellerProfile) });
});

router.patch("/admin/seller-identity/:id/decide", requireAuth, requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const decision = String(req.body?.decision || "").trim();
  if (!["verified", "rejected"].includes(decision)) {
    res.status(400).json({ error: "decision must be verified or rejected" });
    return;
  }
  const [updated] = await db
    .update(sellerIdentityProfilesTable)
    .set({
      identityStatus: decision,
      identityRejectionReason: decision === "rejected" ? String(req.body?.reason || "Rejected").slice(0, 500) : null,
      identityReviewedBy: req.userId!,
      identityReviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(sellerIdentityProfilesTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Not found" });
    return;
  }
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
