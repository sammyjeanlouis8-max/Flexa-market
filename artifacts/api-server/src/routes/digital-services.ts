/**
 * Digital Services API — remote freelance marketplace (second Services section).
 * Prices are always snapshotted from DB packages. No shipping addresses.
 * Checkout gated by DIGITAL_SERVICES_CHECKOUT_ENABLED (Phase 10 compliance).
 */
import { Router } from "express";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import {
  aiScanEventsTable,
  db,
  digitalServiceCategoriesTable,
  digitalFreelancerProfilesTable,
  digitalServiceListingsTable,
  digitalServicePackagesTable,
  digitalOrdersTable,
  digitalOrderEventsTable,
  digitalOrderReviewsTable,
  digitalDisputesTable,
} from "@workspace/db";
import { requireAuth, requireAdmin } from "../middlewares/auth";
import { logAdminAction } from "../lib/auditLogger";
import { getAiScanCostStats } from "../lib/aiScanCache";
import { isUndefinedTableError } from "../lib/promaxBoostGating";
import {
  DIGITAL_SERVICES_CHECKOUT_ENABLED,
  DIGITAL_SERVICES_PUBLIC_LAUNCH,
  DIGITAL_LISTING_STATUSES,
  DIGITAL_PACKAGE_TIERS,
  DIGITAL_SERVICE_CATEGORY_SEEDS,
  assertDigitalCheckoutEnabled,
  canActorTransitionDigitalOrder,
  canTransitionDigitalOrder,
} from "../lib/digitalServicesAccess";

/** Blended Haiku ops estimate for scan workloads (~USD per 1M approx tokens). */
const AI_SCAN_USD_PER_MTOK = 0.8;

const router = Router();

/* ─── Helpers ────────────────────────────────────────────────────────────── */

async function ensureDigitalCategories() {
  for (const cat of DIGITAL_SERVICE_CATEGORY_SEEDS) {
    const [row] = await db.select({ id: digitalServiceCategoriesTable.id })
      .from(digitalServiceCategoriesTable)
      .where(eq(digitalServiceCategoriesTable.slug, cat.slug))
      .limit(1);
    if (row) {
      await db.update(digitalServiceCategoriesTable).set({
        nameEn: cat.nameEn,
        nameFr: cat.nameFr,
        nameHt: cat.nameHt,
        nameEs: cat.nameEs,
        sortOrder: cat.sortOrder,
        isActive: true,
        updatedAt: new Date(),
      }).where(eq(digitalServiceCategoriesTable.id, row.id));
    } else {
      await db.insert(digitalServiceCategoriesTable).values({
        slug: cat.slug,
        nameEn: cat.nameEn,
        nameFr: cat.nameFr,
        nameHt: cat.nameHt,
        nameEs: cat.nameEs,
        sortOrder: cat.sortOrder,
        isActive: true,
      });
    }
  }
}

async function appendOrderEvent(input: {
  orderId: number;
  actorId: number | null;
  fromStatus: string | null;
  toStatus: string;
  note?: string;
}) {
  try {
    await db.insert(digitalOrderEventsTable).values({
      orderId: input.orderId,
      actorId: input.actorId,
      fromStatus: input.fromStatus,
      toStatus: input.toStatus,
      note: input.note ?? "",
    });
  } catch (err) {
    console.warn("digital order event insert skipped", err);
  }
}

async function loadFreelancerForUser(userId: number) {
  const [row] = await db.select().from(digitalFreelancerProfilesTable)
    .where(eq(digitalFreelancerProfilesTable.userId, userId))
    .limit(1);
  return row ?? null;
}

async function requireOwnedListing(
  userId: number,
  listingId: number,
  isAdminUser: boolean,
): Promise<typeof digitalServiceListingsTable.$inferSelect | null> {
  const [listing] = await db.select().from(digitalServiceListingsTable)
    .where(eq(digitalServiceListingsTable.id, listingId))
    .limit(1);
  if (!listing) return null;
  if (isAdminUser) return listing;
  const profile = await loadFreelancerForUser(userId);
  if (!profile || profile.id !== listing.freelancerId) return null;
  return listing;
}

function isAdminUser(user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined): boolean {
  if (!user) return false;
  if (user.isSuperAdmin || user.isAdmin) return true;
  const role = String(user.role || "").trim().toLowerCase().replace(/[\s-_]+/g, "");
  return role === "superadmin" || role === "admin";
}

function normalizeTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((t) => String(t || "").trim().toLowerCase().slice(0, 40))
    .filter(Boolean)
    .slice(0, 20);
}

function normalizeSkills(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((s) => String(s || "").trim().slice(0, 60)).filter(Boolean).slice(0, 40);
}

function normalizeLanguages(raw: unknown): Array<{ code: string; level?: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const code = String((item as any).code || "").trim().toLowerCase().slice(0, 12);
      if (!code) return null;
      const level = (item as any).level != null ? String((item as any).level).trim().slice(0, 40) : undefined;
      return { code, ...(level ? { level } : {}) };
    })
    .filter(Boolean)
    .slice(0, 20) as Array<{ code: string; level?: string }>;
}

function normalizePortfolio(raw: unknown): Array<{ title?: string; url?: string; imageUrl?: string; description?: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const o = item as Record<string, unknown>;
      return {
        title: o.title != null ? String(o.title).slice(0, 120) : undefined,
        url: o.url != null ? String(o.url).slice(0, 500) : undefined,
        imageUrl: o.imageUrl != null ? String(o.imageUrl).slice(0, 500) : undefined,
        description: o.description != null ? String(o.description).slice(0, 500) : undefined,
      };
    })
    .filter(Boolean)
    .slice(0, 30) as Array<{ title?: string; url?: string; imageUrl?: string; description?: string }>;
}

function shapePackage(row: typeof digitalServicePackagesTable.$inferSelect) {
  return {
    id: row.id,
    listingId: row.listingId,
    tier: row.tier,
    priceMinor: row.priceMinor,
    description: row.description,
    deliverables: row.deliverables,
    deliveryDays: row.deliveryDays,
    revisions: row.revisions,
    features: row.features,
    extras: row.extras,
    sortOrder: row.sortOrder,
  };
}

function shapeListing(
  row: typeof digitalServiceListingsTable.$inferSelect,
  packages?: Array<typeof digitalServicePackagesTable.$inferSelect>,
  freelancer?: typeof digitalFreelancerProfilesTable.$inferSelect | null,
) {
  return {
    id: row.id,
    freelancerId: row.freelancerId,
    categoryId: row.categoryId,
    title: row.title,
    description: row.description,
    tags: row.tags,
    status: row.status,
    isSinglePrice: row.isSinglePrice,
    currency: row.currency,
    coverImageUrl: row.coverImageUrl,
    galleryUrls: row.galleryUrls,
    avgRating: row.avgRating,
    ratingCount: row.ratingCount,
    orderCount: row.orderCount,
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    packages: packages ? packages.map(shapePackage) : undefined,
    freelancer: freelancer
      ? {
        id: freelancer.id,
        displayName: freelancer.displayName,
        headline: freelancer.headline,
        avgRating: freelancer.avgRating,
        ratingCount: freelancer.ratingCount,
        country: freelancer.country,
        identityStatus: freelancer.identityStatus,
      }
      : undefined,
  };
}

function shapeOrder(row: typeof digitalOrdersTable.$inferSelect) {
  return {
    id: row.id,
    listingId: row.listingId,
    packageId: row.packageId,
    buyerId: row.buyerId,
    sellerId: row.sellerId,
    status: row.status,
    requirements: row.requirements,
    requirementsAttachments: row.requirementsAttachments,
    deliveryFiles: row.deliveryFiles,
    deliveryNote: row.deliveryNote,
    deadlineAt: row.deadlineAt,
    priceMinor: row.priceMinor,
    currency: row.currency,
    stripePaymentIntentId: row.stripePaymentIntentId,
    revisionCount: row.revisionCount,
    maxRevisions: row.maxRevisions,
    titleSnapshot: row.titleSnapshot,
    packageTierSnapshot: row.packageTierSnapshot,
    cancelledAt: row.cancelledAt,
    cancellationReason: row.cancellationReason,
    completedAt: row.completedAt,
    deliveredAt: row.deliveredAt,
    disputedAt: row.disputedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    // Explicit: digital orders never carry shipping addresses.
    shippingAddressRequired: false,
  };
}

/* ─── PUBLIC / META ──────────────────────────────────────────────────────── */

router.get("/digital-services/launch", async (_req, res) => {
  res.json({
    native: true,
    publicLaunch: DIGITAL_SERVICES_PUBLIC_LAUNCH,
    checkoutEnabled: DIGITAL_SERVICES_CHECKOUT_ENABLED,
    section: "digital",
    parentMenu: "services",
    shippingAddressRequired: false,
    note: DIGITAL_SERVICES_CHECKOUT_ENABLED
      ? null
      : "Checkout disabled until compliance Phase 10 review completes",
  });
});

router.get("/digital-services/categories", async (_req, res): Promise<void> => {
  await ensureDigitalCategories();
  const rows = await db.select().from(digitalServiceCategoriesTable)
    .where(eq(digitalServiceCategoriesTable.isActive, true))
    .orderBy(asc(digitalServiceCategoriesTable.sortOrder), asc(digitalServiceCategoriesTable.id));
  res.json({ categories: rows });
});

router.get("/digital-services/listings", async (req, res): Promise<void> => {
  const q = String(req.query.q || "").trim();
  const categorySlug = String(req.query.categorySlug || "").trim();
  const categoryIdRaw = req.query.categoryId != null ? Number(req.query.categoryId) : null;
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 24));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const conds = [eq(digitalServiceListingsTable.status, "published")];

  if (q) {
    conds.push(or(
      ilike(digitalServiceListingsTable.title, `%${q}%`),
      ilike(digitalServiceListingsTable.description, `%${q}%`),
    )!);
  }

  if (categorySlug) {
    const [cat] = await db.select({ id: digitalServiceCategoriesTable.id })
      .from(digitalServiceCategoriesTable)
      .where(eq(digitalServiceCategoriesTable.slug, categorySlug))
      .limit(1);
    if (!cat) {
      res.json({ listings: [], total: 0 });
      return;
    }
    conds.push(eq(digitalServiceListingsTable.categoryId, cat.id));
  } else if (categoryIdRaw != null && Number.isFinite(categoryIdRaw)) {
    conds.push(eq(digitalServiceListingsTable.categoryId, categoryIdRaw));
  }

  const rows = await db.select().from(digitalServiceListingsTable)
    .where(and(...conds))
    .orderBy(desc(digitalServiceListingsTable.publishedAt), desc(digitalServiceListingsTable.id))
    .limit(limit)
    .offset(offset);

  const [countRow] = await db.select({
    total: sql<number>`count(*)::int`,
  }).from(digitalServiceListingsTable).where(and(...conds));

  res.json({
    listings: rows.map((r) => shapeListing(r)),
    total: countRow?.total ?? rows.length,
    shippingAddressRequired: false,
  });
});

router.get("/digital-services/listings/:id", async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }
  const [listing] = await db.select().from(digitalServiceListingsTable)
    .where(eq(digitalServiceListingsTable.id, id))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }
  if (listing.status !== "published") {
    // Owners / admins can still fetch via authenticated path later; public only sees published.
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const packages = await db.select().from(digitalServicePackagesTable)
    .where(eq(digitalServicePackagesTable.listingId, listing.id))
    .orderBy(asc(digitalServicePackagesTable.sortOrder), asc(digitalServicePackagesTable.id));

  const [freelancer] = await db.select().from(digitalFreelancerProfilesTable)
    .where(eq(digitalFreelancerProfilesTable.id, listing.freelancerId))
    .limit(1);

  res.json({
    listing: shapeListing(listing, packages, freelancer ?? null),
    shippingAddressRequired: false,
  });
});

/* ─── FREELANCER PROFILE ─────────────────────────────────────────────────── */

router.post("/digital-services/freelancer/register", requireAuth, async (req, res): Promise<void> => {
  const existing = await loadFreelancerForUser(req.userId!);
  if (existing) {
    res.status(200).json({ profile: existing, deduped: true });
    return;
  }

  const body = req.body || {};
  const displayName = String(body.displayName || req.user?.name || "").trim().slice(0, 120);
  if (!displayName) {
    res.status(400).json({ error: "displayName is required" });
    return;
  }

  const [created] = await db.insert(digitalFreelancerProfilesTable).values({
    userId: req.userId!,
    displayName,
    headline: String(body.headline || "").trim().slice(0, 200),
    bio: String(body.bio || "").trim().slice(0, 4000),
    skills: normalizeSkills(body.skills),
    languages: normalizeLanguages(body.languages),
    portfolio: normalizePortfolio(body.portfolio),
    country: body.country ? String(body.country).trim().toUpperCase().slice(0, 2) : null,
    status: "active",
    termsAcceptedAt: body.termsAccepted === true || body.termsAcceptedAt ? new Date() : null,
    publishedAt: new Date(),
  }).returning();

  res.status(201).json({ profile: created, deduped: false });
});

router.patch("/digital-services/freelancer/me", requireAuth, async (req, res): Promise<void> => {
  const profile = await loadFreelancerForUser(req.userId!);
  if (!profile) {
    res.status(404).json({ error: "Freelancer profile not found. Register first." });
    return;
  }

  const body = req.body || {};
  const patch: Partial<typeof digitalFreelancerProfilesTable.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (body.displayName != null) {
    const displayName = String(body.displayName).trim().slice(0, 120);
    if (!displayName) {
      res.status(400).json({ error: "displayName cannot be empty" });
      return;
    }
    patch.displayName = displayName;
  }
  if (body.headline != null) patch.headline = String(body.headline).trim().slice(0, 200);
  if (body.bio != null) patch.bio = String(body.bio).trim().slice(0, 4000);
  if (body.skills != null) patch.skills = normalizeSkills(body.skills);
  if (body.languages != null) patch.languages = normalizeLanguages(body.languages);
  if (body.portfolio != null) patch.portfolio = normalizePortfolio(body.portfolio);
  if (body.country != null) {
    patch.country = body.country ? String(body.country).trim().toUpperCase().slice(0, 2) : null;
  }
  if (body.status != null) {
    const status = String(body.status).trim().toLowerCase();
    if (!["active", "paused", "draft", "closed"].includes(status)) {
      res.status(400).json({ error: "Invalid status" });
      return;
    }
    patch.status = status;
  }

  const [updated] = await db.update(digitalFreelancerProfilesTable)
    .set(patch)
    .where(eq(digitalFreelancerProfilesTable.id, profile.id))
    .returning();

  res.json({ profile: updated });
});

router.get("/digital-services/freelancer/me", requireAuth, async (req, res): Promise<void> => {
  const profile = await loadFreelancerForUser(req.userId!);
  if (!profile) {
    res.status(404).json({ error: "Freelancer profile not found" });
    return;
  }
  res.json({ profile });
});

/* ─── LISTINGS (seller) ──────────────────────────────────────────────────── */

router.post("/digital-services/listings", requireAuth, async (req, res): Promise<void> => {
  const profile = await loadFreelancerForUser(req.userId!);
  if (!profile) {
    res.status(400).json({ error: "Register as a digital freelancer first", code: "FREELANCER_REQUIRED" });
    return;
  }
  if (profile.status === "suspended" || profile.status === "closed") {
    res.status(403).json({ error: "Freelancer profile is not active" });
    return;
  }

  const body = req.body || {};
  const title = String(body.title || "").trim().slice(0, 160);
  if (!title) {
    res.status(400).json({ error: "title is required" });
    return;
  }

  const categoryId = Number(body.categoryId);
  if (!Number.isFinite(categoryId)) {
    res.status(400).json({ error: "categoryId is required" });
    return;
  }
  const [cat] = await db.select({ id: digitalServiceCategoriesTable.id })
    .from(digitalServiceCategoriesTable)
    .where(and(
      eq(digitalServiceCategoriesTable.id, categoryId),
      eq(digitalServiceCategoriesTable.isActive, true),
    ))
    .limit(1);
  if (!cat) {
    res.status(400).json({ error: "Invalid category" });
    return;
  }

  let status = String(body.status || "draft").trim().toLowerCase();
  if (!DIGITAL_LISTING_STATUSES.includes(status as any)) status = "draft";
  if (status === "rejected") status = "draft";

  const currency = String(body.currency || "USD").trim().toUpperCase().slice(0, 3) || "USD";

  const [created] = await db.insert(digitalServiceListingsTable).values({
    freelancerId: profile.id,
    categoryId,
    title,
    // Optional AI description can enrich this later — client/server may pass description as-is.
    description: String(body.description || "").trim().slice(0, 10000),
    tags: normalizeTags(body.tags),
    status,
    isSinglePrice: body.isSinglePrice === true,
    currency,
    coverImageUrl: body.coverImageUrl ? String(body.coverImageUrl).slice(0, 500) : null,
    galleryUrls: Array.isArray(body.galleryUrls)
      ? body.galleryUrls.map((u: unknown) => String(u).slice(0, 500)).filter(Boolean).slice(0, 12)
      : [],
    publishedAt: status === "published" ? new Date() : null,
  }).returning();

  res.status(201).json({ listing: shapeListing(created) });
});

router.patch("/digital-services/listings/:id", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }

  const listing = await requireOwnedListing(req.userId!, id, isAdminUser(req.user));
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const body = req.body || {};
  const patch: Partial<typeof digitalServiceListingsTable.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (body.title != null) {
    const title = String(body.title).trim().slice(0, 160);
    if (!title) {
      res.status(400).json({ error: "title cannot be empty" });
      return;
    }
    patch.title = title;
  }
  if (body.description != null) patch.description = String(body.description).trim().slice(0, 10000);
  if (body.tags != null) patch.tags = normalizeTags(body.tags);
  if (body.isSinglePrice != null) patch.isSinglePrice = body.isSinglePrice === true;
  if (body.currency != null) patch.currency = String(body.currency).trim().toUpperCase().slice(0, 3) || listing.currency;
  if (body.coverImageUrl !== undefined) {
    patch.coverImageUrl = body.coverImageUrl ? String(body.coverImageUrl).slice(0, 500) : null;
  }
  if (body.galleryUrls != null && Array.isArray(body.galleryUrls)) {
    patch.galleryUrls = body.galleryUrls.map((u: unknown) => String(u).slice(0, 500)).filter(Boolean).slice(0, 12);
  }
  if (body.categoryId != null) {
    const categoryId = Number(body.categoryId);
    const [cat] = await db.select({ id: digitalServiceCategoriesTable.id })
      .from(digitalServiceCategoriesTable)
      .where(and(
        eq(digitalServiceCategoriesTable.id, categoryId),
        eq(digitalServiceCategoriesTable.isActive, true),
      ))
      .limit(1);
    if (!cat) {
      res.status(400).json({ error: "Invalid category" });
      return;
    }
    patch.categoryId = categoryId;
  }
  if (body.status != null) {
    const status = String(body.status).trim().toLowerCase();
    if (!DIGITAL_LISTING_STATUSES.includes(status as any)) {
      res.status(400).json({ error: "Invalid status" });
      return;
    }
    if (status === "rejected" && !isAdminUser(req.user)) {
      res.status(403).json({ error: "Only admins can reject listings" });
      return;
    }
    patch.status = status;
    if (status === "published" && !listing.publishedAt) patch.publishedAt = new Date();
    if (status === "rejected" && body.rejectionReason != null) {
      patch.rejectionReason = String(body.rejectionReason).slice(0, 500);
    }
  }

  const [updated] = await db.update(digitalServiceListingsTable)
    .set(patch)
    .where(eq(digitalServiceListingsTable.id, listing.id))
    .returning();

  res.json({ listing: shapeListing(updated) });
});

router.put("/digital-services/listings/:id/packages", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }

  const listing = await requireOwnedListing(req.userId!, id, isAdminUser(req.user));
  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const rawPackages = Array.isArray(req.body?.packages) ? req.body.packages : null;
  if (!rawPackages || rawPackages.length === 0) {
    res.status(400).json({ error: "packages array is required" });
    return;
  }

  const parsed: Array<{
    tier: string;
    priceMinor: number;
    description: string;
    deliverables: string[];
    deliveryDays: number;
    revisions: number;
    features: Record<string, unknown>;
    extras: Array<{ name: string; priceMinor: number; description?: string }>;
    sortOrder: number;
  }> = [];

  const seenTiers = new Set<string>();
  for (let i = 0; i < rawPackages.length; i++) {
    const p = rawPackages[i] || {};
    const tier = String(p.tier || "").trim().toLowerCase();
    if (!DIGITAL_PACKAGE_TIERS.includes(tier as any)) {
      res.status(400).json({ error: `Invalid package tier: ${tier}` });
      return;
    }
    if (seenTiers.has(tier)) {
      res.status(400).json({ error: `Duplicate package tier: ${tier}` });
      return;
    }
    seenTiers.add(tier);

    const priceMinor = Number(p.priceMinor);
    if (!Number.isFinite(priceMinor) || priceMinor < 0 || !Number.isInteger(priceMinor)) {
      res.status(400).json({ error: `priceMinor must be a non-negative integer for tier ${tier}` });
      return;
    }

    const deliveryDays = Math.max(1, Math.min(365, Number(p.deliveryDays) || 3));
    const revisions = Math.max(0, Math.min(50, Number(p.revisions) || 0));

    parsed.push({
      tier,
      priceMinor,
      description: String(p.description || "").trim().slice(0, 2000),
      deliverables: Array.isArray(p.deliverables)
        ? p.deliverables.map((d: unknown) => String(d).slice(0, 200)).filter(Boolean).slice(0, 30)
        : [],
      deliveryDays,
      revisions,
      features: p.features && typeof p.features === "object" && !Array.isArray(p.features)
        ? p.features as Record<string, unknown>
        : {},
      extras: Array.isArray(p.extras)
        ? p.extras.slice(0, 20).map((e: any) => ({
          name: String(e?.name || "").slice(0, 120),
          priceMinor: Math.max(0, Math.floor(Number(e?.priceMinor) || 0)),
          description: e?.description != null ? String(e.description).slice(0, 500) : undefined,
        })).filter((e: { name: string }) => e.name)
        : [],
      sortOrder: DIGITAL_PACKAGE_TIERS.indexOf(tier as any),
    });
  }

  if (listing.isSinglePrice && !seenTiers.has("basic")) {
    res.status(400).json({ error: "Single-price listings require a basic package" });
    return;
  }

  const saved = await db.transaction(async (tx) => {
    await tx.delete(digitalServicePackagesTable)
      .where(eq(digitalServicePackagesTable.listingId, listing.id));
    const inserted = await tx.insert(digitalServicePackagesTable).values(
      parsed.map((p) => ({
        listingId: listing.id,
        tier: p.tier,
        priceMinor: p.priceMinor,
        description: p.description,
        deliverables: p.deliverables,
        deliveryDays: p.deliveryDays,
        revisions: p.revisions,
        features: p.features,
        extras: p.extras,
        sortOrder: p.sortOrder,
      })),
    ).returning();
    return inserted;
  });

  res.json({ packages: saved.map(shapePackage) });
});

/* ─── ORDERS ─────────────────────────────────────────────────────────────── */

router.post("/digital-services/orders", requireAuth, async (req, res): Promise<void> => {
  const checkout = assertDigitalCheckoutEnabled();
  if (!checkout.ok) {
    res.status(403).json({
      error: checkout.error,
      code: "DIGITAL_CHECKOUT_DISABLED",
    });
    return;
  }

  const body = req.body || {};
  const listingId = Number(body.listingId);
  const packageId = Number(body.packageId);
  if (!Number.isFinite(listingId) || !Number.isFinite(packageId)) {
    res.status(400).json({ error: "listingId and packageId are required" });
    return;
  }

  const idempotencyKey = body.idempotencyKey
    ? String(body.idempotencyKey).trim().slice(0, 120)
    : null;

  if (idempotencyKey) {
    const [existing] = await db.select().from(digitalOrdersTable)
      .where(eq(digitalOrdersTable.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing) {
      if (existing.buyerId !== req.userId!) {
        res.status(409).json({ error: "Idempotency key already used", code: "IDEMPOTENCY_CONFLICT" });
        return;
      }
      res.status(200).json({ order: shapeOrder(existing), deduped: true });
      return;
    }
  }

  const [listing] = await db.select().from(digitalServiceListingsTable)
    .where(and(
      eq(digitalServiceListingsTable.id, listingId),
      eq(digitalServiceListingsTable.status, "published"),
    ))
    .limit(1);
  if (!listing) {
    res.status(404).json({ error: "Listing not found or not published" });
    return;
  }

  const [pkg] = await db.select().from(digitalServicePackagesTable)
    .where(and(
      eq(digitalServicePackagesTable.id, packageId),
      eq(digitalServicePackagesTable.listingId, listingId),
    ))
    .limit(1);
  if (!pkg) {
    res.status(404).json({ error: "Package not found for this listing" });
    return;
  }

  const [freelancer] = await db.select().from(digitalFreelancerProfilesTable)
    .where(eq(digitalFreelancerProfilesTable.id, listing.freelancerId))
    .limit(1);
  if (!freelancer || freelancer.status !== "active") {
    res.status(409).json({ error: "Seller is not accepting orders" });
    return;
  }
  if (freelancer.userId === req.userId!) {
    res.status(400).json({ error: "You cannot order your own listing" });
    return;
  }

  // Never accept client price — snapshot from package.
  const priceMinor = pkg.priceMinor;
  const currency = listing.currency || "USD";
  const deadlineAt = new Date(Date.now() + pkg.deliveryDays * 24 * 60 * 60 * 1000);

  let created: typeof digitalOrdersTable.$inferSelect;
  try {
    [created] = await db.insert(digitalOrdersTable).values({
      listingId: listing.id,
      packageId: pkg.id,
      buyerId: req.userId!,
      sellerId: freelancer.userId,
      status: "awaiting_payment",
      requirements: String(body.requirements || "").trim().slice(0, 10000),
      requirementsAttachments: Array.isArray(body.requirementsAttachments)
        ? body.requirementsAttachments.slice(0, 20).map((a: any) => ({
          url: String(a?.url || "").slice(0, 500),
          name: a?.name != null ? String(a.name).slice(0, 200) : undefined,
        })).filter((a: { url: string }) => a.url)
        : [],
      priceMinor,
      currency,
      idempotencyKey,
      maxRevisions: pkg.revisions,
      titleSnapshot: listing.title,
      packageTierSnapshot: pkg.tier,
      deadlineAt,
    }).returning();
  } catch (err: any) {
    // Race on unique idempotency key
    if (idempotencyKey && String(err?.message || "").includes("digital_orders_idempotency")) {
      const [existing] = await db.select().from(digitalOrdersTable)
        .where(eq(digitalOrdersTable.idempotencyKey, idempotencyKey))
        .limit(1);
      if (existing && existing.buyerId === req.userId!) {
        res.status(200).json({ order: shapeOrder(existing), deduped: true });
        return;
      }
      res.status(409).json({ error: "Idempotency key already used", code: "IDEMPOTENCY_CONFLICT" });
      return;
    }
    throw err;
  }

  await appendOrderEvent({
    orderId: created.id,
    actorId: req.userId!,
    fromStatus: null,
    toStatus: "awaiting_payment",
    note: "Order created",
  });

  res.status(201).json({
    order: shapeOrder(created),
    deduped: false,
    shippingAddressRequired: false,
  });
});

router.post("/digital-services/orders/:id/transition", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid order id" });
    return;
  }

  const toStatus = String(req.body?.toStatus || "").trim().toLowerCase();
  const note = req.body?.note != null ? String(req.body.note).trim().slice(0, 1000) : "";

  if (!toStatus) {
    res.status(400).json({ error: "toStatus is required" });
    return;
  }

  const [order] = await db.select().from(digitalOrdersTable)
    .where(eq(digitalOrdersTable.id, id))
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }

  const admin = isAdminUser(req.user);
  const isBuyer = order.buyerId === req.userId;
  const isSeller = order.sellerId === req.userId;
  if (!admin && !isBuyer && !isSeller) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  if (!canTransitionDigitalOrder(order.status, toStatus)) {
    res.status(400).json({
      error: `Cannot transition from ${order.status} to ${toStatus}`,
      code: "INVALID_TRANSITION",
    });
    return;
  }

  const actorRole: "buyer" | "seller" | "admin" = admin ? "admin" : isBuyer ? "buyer" : "seller";
  if (!canActorTransitionDigitalOrder(order.status, toStatus, actorRole)) {
    res.status(403).json({
      error: `Role ${actorRole} cannot transition from ${order.status} to ${toStatus}`,
      code: "TRANSITION_ROLE_DENIED",
    });
    return;
  }

  // Payment-gated transitions stay blocked while checkout is disabled.
  if (
    order.status === "awaiting_payment"
    && toStatus === "awaiting_requirements"
    && !DIGITAL_SERVICES_CHECKOUT_ENABLED
    && !admin
  ) {
    const checkout = assertDigitalCheckoutEnabled();
    res.status(403).json({
      error: checkout.error,
      code: "DIGITAL_CHECKOUT_DISABLED",
    });
    return;
  }

  if (toStatus === "revision_requested" && order.revisionCount >= order.maxRevisions && !admin) {
    res.status(400).json({
      error: "No revisions remaining",
      code: "REVISION_LIMIT",
    });
    return;
  }

  const patch: Partial<typeof digitalOrdersTable.$inferInsert> = {
    status: toStatus,
    updatedAt: new Date(),
  };

  if (toStatus === "cancelled") {
    patch.cancelledAt = new Date();
    patch.cancellationReason = note || null;
  }
  if (toStatus === "completed") patch.completedAt = new Date();
  if (toStatus === "delivered") {
    patch.deliveredAt = new Date();
    if (Array.isArray(req.body?.deliveryFiles)) {
      patch.deliveryFiles = req.body.deliveryFiles.slice(0, 30).map((f: any) => ({
        url: String(f?.url || "").slice(0, 500),
        name: f?.name != null ? String(f.name).slice(0, 200) : undefined,
        note: f?.note != null ? String(f.note).slice(0, 500) : undefined,
      })).filter((f: { url: string }) => f.url);
    }
    if (req.body?.deliveryNote != null) {
      patch.deliveryNote = String(req.body.deliveryNote).trim().slice(0, 4000);
    }
  }
  if (toStatus === "disputed") patch.disputedAt = new Date();
  if (toStatus === "revision_requested") {
    patch.revisionCount = order.revisionCount + 1;
  }
  if (toStatus === "confirmed" && req.body?.requirements != null) {
    patch.requirements = String(req.body.requirements).trim().slice(0, 10000);
  }
  if (
    (toStatus === "confirmed" || toStatus === "awaiting_requirements")
    && Array.isArray(req.body?.requirementsAttachments)
  ) {
    patch.requirementsAttachments = req.body.requirementsAttachments.slice(0, 20).map((a: any) => ({
      url: String(a?.url || "").slice(0, 500),
      name: a?.name != null ? String(a.name).slice(0, 200) : undefined,
    })).filter((a: { url: string }) => a.url);
  }

  const [updated] = await db.update(digitalOrdersTable)
    .set(patch)
    .where(and(
      eq(digitalOrdersTable.id, order.id),
      eq(digitalOrdersTable.status, order.status),
    ))
    .returning();

  if (!updated) {
    res.status(409).json({ error: "Order status changed concurrently", code: "CONFLICT" });
    return;
  }

  await appendOrderEvent({
    orderId: order.id,
    actorId: req.userId!,
    fromStatus: order.status,
    toStatus,
    note,
  });

  if (toStatus === "disputed") {
    try {
      await db.insert(digitalDisputesTable).values({
        orderId: order.id,
        openedById: req.userId!,
        reason: note || "Dispute opened",
        details: String(req.body?.details || "").slice(0, 4000),
        status: "open",
      });
    } catch (err) {
      console.warn("digital dispute insert skipped", err);
    }
  }

  if (toStatus === "completed") {
    try {
      await db.update(digitalServiceListingsTable)
        .set({
          orderCount: sql`${digitalServiceListingsTable.orderCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(digitalServiceListingsTable.id, order.listingId));
      const [listing] = await db.select({ freelancerId: digitalServiceListingsTable.freelancerId })
        .from(digitalServiceListingsTable)
        .where(eq(digitalServiceListingsTable.id, order.listingId))
        .limit(1);
      if (listing) {
        await db.update(digitalFreelancerProfilesTable)
          .set({
            completedOrders: sql`${digitalFreelancerProfilesTable.completedOrders} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(digitalFreelancerProfilesTable.id, listing.freelancerId));
      }
    } catch (err) {
      console.warn("digital completed counters update skipped", err);
    }
  }

  // Mirror services admin audit lightly for privileged admin transitions.
  if (admin) {
    const risk =
      toStatus === "refunded" || toStatus === "cancelled"
        ? "high"
        : toStatus === "disputed" || toStatus === "completed"
          ? "medium"
          : "low";
    await logAdminAction(req, {
      actionType: `digital_order_${toStatus}`,
      actionCategory: toStatus === "refunded" ? "escrow" : "system",
      description: `Digital order #${order.id}: ${order.status} → ${toStatus}`,
      targetType: "digital_order",
      targetId: order.id,
      beforeState: { status: order.status },
      afterState: { status: toStatus },
      metadata: { note: note || null },
      riskLevel: risk,
    });
  }

  res.json({ order: shapeOrder(updated) });
});

router.get("/digital-services/orders/mine", requireAuth, async (req, res): Promise<void> => {
  const role = String(req.query.role || "all").trim().toLowerCase();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

  let cond;
  if (role === "buyer") {
    cond = eq(digitalOrdersTable.buyerId, req.userId!);
  } else if (role === "seller") {
    cond = eq(digitalOrdersTable.sellerId, req.userId!);
  } else {
    cond = or(
      eq(digitalOrdersTable.buyerId, req.userId!),
      eq(digitalOrdersTable.sellerId, req.userId!),
    );
  }

  const rows = await db.select().from(digitalOrdersTable)
    .where(cond!)
    .orderBy(desc(digitalOrdersTable.createdAt))
    .limit(limit);

  res.json({
    orders: rows.map(shapeOrder),
    shippingAddressRequired: false,
  });
});

/* ─── ADMIN ──────────────────────────────────────────────────────────────── */

router.get("/digital-services/admin/overview", requireAuth, requireAdmin, async (_req, res) => {
  const asInt = (n: unknown) => {
    const v = Number(n);
    return Number.isFinite(v) ? v : 0;
  };

  const [listingCounts] = await db.select({
    total: sql<number>`count(*)::int`,
    published: sql<number>`count(*) FILTER (WHERE status = 'published')::int`,
    draft: sql<number>`count(*) FILTER (WHERE status = 'draft')::int`,
    paused: sql<number>`count(*) FILTER (WHERE status = 'paused')::int`,
    rejected: sql<number>`count(*) FILTER (WHERE status = 'rejected')::int`,
  }).from(digitalServiceListingsTable);

  const [orderByStatus] = await db.select({
    total: sql<number>`count(*)::int`,
    awaitingPayment: sql<number>`count(*) FILTER (WHERE status = 'awaiting_payment')::int`,
    awaitingRequirements: sql<number>`count(*) FILTER (WHERE status = 'awaiting_requirements')::int`,
    confirmed: sql<number>`count(*) FILTER (WHERE status = 'confirmed')::int`,
    inProgress: sql<number>`count(*) FILTER (WHERE status = 'in_progress')::int`,
    delivered: sql<number>`count(*) FILTER (WHERE status = 'delivered')::int`,
    revisionRequested: sql<number>`count(*) FILTER (WHERE status = 'revision_requested')::int`,
    completed: sql<number>`count(*) FILTER (WHERE status = 'completed')::int`,
    cancelled: sql<number>`count(*) FILTER (WHERE status = 'cancelled')::int`,
    disputed: sql<number>`count(*) FILTER (WHERE status = 'disputed')::int`,
    refunded: sql<number>`count(*) FILTER (WHERE status = 'refunded')::int`,
  }).from(digitalOrdersTable);

  const inProgressActive = asInt(orderByStatus?.confirmed)
    + asInt(orderByStatus?.inProgress)
    + asInt(orderByStatus?.awaitingRequirements)
    + asInt(orderByStatus?.revisionRequested);
  /** Digital file deliveries awaiting buyer accept / revision. */
  const pendingDeliveries = asInt(orderByStatus?.delivered);

  const [freelancerCounts] = await db.select({
    total: sql<number>`count(*)::int`,
    active: sql<number>`count(*) FILTER (WHERE status = 'active')::int`,
    draft: sql<number>`count(*) FILTER (WHERE status = 'draft')::int`,
    paused: sql<number>`count(*) FILTER (WHERE status = 'paused')::int`,
    suspended: sql<number>`count(*) FILTER (WHERE status = 'suspended')::int`,
  }).from(digitalFreelancerProfilesTable);

  const [identityCounts] = await db.select({
    unverified: sql<number>`count(*) FILTER (WHERE identity_status = 'unverified')::int`,
    pendingReview: sql<number>`count(*) FILTER (WHERE identity_status = 'pending_review')::int`,
    verified: sql<number>`count(*) FILTER (WHERE identity_status = 'verified')::int`,
    rejected: sql<number>`count(*) FILTER (WHERE identity_status = 'rejected')::int`,
    suspended: sql<number>`count(*) FILTER (WHERE identity_status = 'suspended')::int`,
  }).from(digitalFreelancerProfilesTable);

  const [disputeCounts] = await db.select({
    open: sql<number>`count(*) FILTER (WHERE status = 'open')::int`,
    underReview: sql<number>`count(*) FILTER (WHERE status = 'under_review')::int`,
    resolvedBuyer: sql<number>`count(*) FILTER (WHERE status = 'resolved_buyer')::int`,
    resolvedSeller: sql<number>`count(*) FILTER (WHERE status = 'resolved_seller')::int`,
    refunded: sql<number>`count(*) FILTER (WHERE status = 'refunded')::int`,
    dismissed: sql<number>`count(*) FILTER (WHERE status = 'dismissed')::int`,
    total: sql<number>`count(*)::int`,
  }).from(digitalDisputesTable);

  let aiUsage = {
    totalEvents: 0,
    successEvents: 0,
    approxTokens: 0,
    estimatedCostUsd: 0,
    uniqueContentHashes: 0,
    byMode: [] as Array<{ mode: string; count: number; successCount: number; approxTokens: number }>,
    processLocal: getAiScanCostStats(),
    tablesReady: true,
  };

  try {
    const [aiTotals] = await db
      .select({
        total: sql<number>`count(*)::int`,
        success: sql<number>`count(*) FILTER (WHERE ${aiScanEventsTable.success} = true)::int`,
        approxTokens: sql<number>`coalesce(sum(${aiScanEventsTable.approxTokens}), 0)::int`,
        uniqueHashes: sql<number>`count(distinct ${aiScanEventsTable.contentHash})::int`,
      })
      .from(aiScanEventsTable);

    const aiByMode = await db
      .select({
        mode: aiScanEventsTable.mode,
        count: sql<number>`count(*)::int`,
        successCount: sql<number>`count(*) FILTER (WHERE ${aiScanEventsTable.success} = true)::int`,
        approxTokens: sql<number>`coalesce(sum(${aiScanEventsTable.approxTokens}), 0)::int`,
      })
      .from(aiScanEventsTable)
      .groupBy(aiScanEventsTable.mode);

    const approxTokens = asInt(aiTotals?.approxTokens);
    aiUsage = {
      totalEvents: asInt(aiTotals?.total),
      successEvents: asInt(aiTotals?.success),
      approxTokens,
      estimatedCostUsd: Math.round((approxTokens / 1_000_000) * AI_SCAN_USD_PER_MTOK * 10000) / 10000,
      uniqueContentHashes: asInt(aiTotals?.uniqueHashes),
      byMode: aiByMode.map((r) => ({
        mode: String(r.mode ?? ""),
        count: asInt(r.count),
        successCount: asInt(r.successCount),
        approxTokens: asInt(r.approxTokens),
      })),
      processLocal: getAiScanCostStats(),
      tablesReady: true,
    };
  } catch (err) {
    if (!isUndefinedTableError(err)) throw err;
    aiUsage = { ...aiUsage, tablesReady: false, processLocal: getAiScanCostStats() };
  }

  res.json({
    listings: listingCounts,
    orders: {
      total: asInt(orderByStatus?.total),
      byStatus: {
        awaiting_payment: asInt(orderByStatus?.awaitingPayment),
        awaiting_requirements: asInt(orderByStatus?.awaitingRequirements),
        confirmed: asInt(orderByStatus?.confirmed),
        in_progress: asInt(orderByStatus?.inProgress),
        delivered: asInt(orderByStatus?.delivered),
        revision_requested: asInt(orderByStatus?.revisionRequested),
        completed: asInt(orderByStatus?.completed),
        cancelled: asInt(orderByStatus?.cancelled),
        disputed: asInt(orderByStatus?.disputed),
        refunded: asInt(orderByStatus?.refunded),
      },
      /** Backward-compatible rollups used by older clients. */
      awaitingPayment: asInt(orderByStatus?.awaitingPayment),
      inProgress: inProgressActive,
      pendingDeliveries,
      completed: asInt(orderByStatus?.completed),
      disputed: asInt(orderByStatus?.disputed),
      refunded: asInt(orderByStatus?.refunded),
      cancelled: asInt(orderByStatus?.cancelled),
    },
    freelancers: freelancerCounts,
    identity: {
      ...identityCounts,
      pending: asInt(identityCounts?.pendingReview),
    },
    disputes: {
      open: asInt(disputeCounts?.open),
      underReview: asInt(disputeCounts?.underReview),
      resolvedBuyer: asInt(disputeCounts?.resolvedBuyer),
      resolvedSeller: asInt(disputeCounts?.resolvedSeller),
      refunded: asInt(disputeCounts?.refunded),
      dismissed: asInt(disputeCounts?.dismissed),
      total: asInt(disputeCounts?.total),
    },
    openDisputes: asInt(disputeCounts?.open) + asInt(disputeCounts?.underReview),
    refunds: {
      ordersRefunded: asInt(orderByStatus?.refunded),
      disputesRefunded: asInt(disputeCounts?.refunded),
    },
    commissions: {
      status: "placeholder",
      note: "Platform commission reporting for digital services is not enabled yet.",
      rateBps: null,
      earnedMinor: 0,
      currency: "USD",
    },
    aiUsage,
    checkoutEnabled: DIGITAL_SERVICES_CHECKOUT_ENABLED,
    publicLaunch: DIGITAL_SERVICES_PUBLIC_LAUNCH,
    shippingAddressRequired: false,
    generatedAt: new Date().toISOString(),
  });
});

export default router;
