/**
 * Flexa Digital Services — freelancer gigs, packages, orders, delivery metadata.
 * Checkout and in-app payment are disabled until billing is enabled platform-wide.
 */
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { and, eq, sql } from "drizzle-orm";
import { conversationsTable, db, messagesTable, usersTable } from "@workspace/db";
import { requireAuth, optionalAuth, requireNotRestricted } from "../middlewares/auth";
import { completeChat, isCapabilityEnabled, type ChatTurn } from "../lib/flexaAi";
import { assertWithinDailyQuota, recordAiUsage } from "../lib/flexaAiUsage";
import { resolveBuyerCountry } from "../lib/wholesaleCountry";
import { emitNewMessage, emitConvUpdate } from "../lib/socketServer";
import {
  DIGITAL_KEYLESS_RETRY_SECONDS,
  digitalAmounts,
  digitalInvoiceText,
  digitalOrderReplayMode,
} from "../lib/digitalBilling";
import { logger } from "../lib/logger";
import { digitalOrderTransition, digitalPayoutRoute } from "../lib/digitalOrderSettlementPolicy";
import { publicDisplayName } from "../lib/publicDisplayName";
import {
  DIGITAL_SERVICES_CARD_MESSAGE_TYPE,
  buildDigitalServicesCardPayload,
  digitalServicesCardClientMessageId,
  digitalServicesCardPreview,
  serializeDigitalServicesCard,
} from "../lib/digitalServicesChatCard";
import {
  isValidUsernameCandidate,
  normalizeUsername,
} from "../lib/videoProfileUsername";
import {
  digitalCategoryFilterSlugs,
  digitalCategorySearchTerms,
  resolveDigitalCategorySlug,
} from "../lib/digitalCategoryMatch";

const router = Router();

const digitalLimiter = rateLimit({
  windowMs: 60_000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many digital services requests." },
});

const PACKAGE_TIERS = new Set(["basic", "standard", "premium"]);
const AI_LANGS = new Set(["en", "fr", "ht", "es"]);

function rowsOf<T = Record<string, unknown>>(result: unknown): T[] {
  const r = result as { rows?: T[] };
  if (Array.isArray(r?.rows)) return r.rows;
  if (Array.isArray(result)) return result as T[];
  return [];
}

function rowOne<T = Record<string, unknown>>(result: unknown): T | null {
  const list = rowsOf<T>(result);
  return list[0] ?? null;
}

/** Build a parameterized Postgres text[] literal (drizzle `${arr}::text[]` binds as scalar and fails). */
function pgTextArray(values: string[]) {
  if (!values.length) return sql`ARRAY[]::text[]`;
  return sql`ARRAY[${sql.join(values.map((v) => sql`${v}`), sql`, `)}]::text[]`;
}

function clampText(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

function clampStringArray(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => String(x ?? "").trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

/** Fiverr-like seller levels from completed digital orders. */
function sellerLevelFromOrders(completed: number): string {
  const n = Math.max(0, Number(completed) || 0);
  if (n >= 50) return "Top Rated";
  if (n >= 20) return "Level 2";
  if (n >= 5) return "Level 1";
  if (n >= 1) return "Rising";
  return "New";
}

async function upsertListingPackages(
  listingId: number,
  packages: unknown[],
  executor: Pick<typeof db, "execute"> = db,
): Promise<void> {
  for (const pkg of packages.slice(0, 3)) {
    const row = pkg as Record<string, unknown>;
    const tier = clampText(row?.tier, 32).toLowerCase();
    if (!PACKAGE_TIERS.has(tier)) continue;
    const title = clampText(row?.title, 200);
    if (!title) continue;
    const description = clampText(row?.description, 4000);
    const priceCents = Math.max(
      0,
      Math.min(
        50_000_000,
        Math.round(
          Number(row?.priceCents ?? row?.price ?? 0) * (row?.priceCents != null ? 1 : 100),
        ),
      ),
    );
    const currency = clampText(row?.currency ?? "USD", 8) || "USD";
    const deliveryDays = Math.max(1, Math.min(90, Number(row?.deliveryDays) || 3));
    const revisions = Math.max(0, Math.min(99, Number(row?.revisions) || 1));
    const features = clampStringArray(row?.features, 20, 200);
    const featuresArr = pgTextArray(features);
    await executor.execute(sql`
      INSERT INTO digital_service_packages
        (listing_id, tier, title, description, price_cents, currency, delivery_days, revisions, features)
      VALUES
        (${listingId}, ${tier}, ${title}, ${description}, ${priceCents}, ${currency}, ${deliveryDays}, ${revisions}, ${featuresArr})
      ON CONFLICT (listing_id, tier) DO UPDATE SET
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        price_cents = EXCLUDED.price_cents,
        currency = EXCLUDED.currency,
        delivery_days = EXCLUDED.delivery_days,
        revisions = EXCLUDED.revisions,
        features = EXCLUDED.features
    `);
  }
}

function defaultPackagesFromBody(body: Record<string, unknown>, title: string) {
  const basePrice = Math.max(
    5,
    Math.min(50_000, Number(body?.price ?? body?.startingPrice ?? 25) || 25),
  );
  const deliveryDays = Math.max(1, Math.min(90, Number(body?.deliveryDays) || 3));
  const revisions = Math.max(0, Math.min(99, Number(body?.revisions) || 1));
  const includes = clampText(body?.includes ?? body?.deliverables, 2000);
  const features = includes
    ? includes.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8)
    : ["Professional delivery", "Source files when applicable"];
  return [
    {
      tier: "basic",
      title: `Basic · ${title}`.slice(0, 200),
      description: "Starter package",
      price: basePrice,
      deliveryDays,
      revisions,
      features,
    },
    {
      tier: "standard",
      title: `Standard · ${title}`.slice(0, 200),
      description: "Most popular",
      price: Math.round(basePrice * 2),
      deliveryDays: Math.max(1, deliveryDays - 1),
      revisions: revisions + 1,
      features: [...features, "Priority support"].slice(0, 10),
    },
    {
      tier: "premium",
      title: `Premium · ${title}`.slice(0, 200),
      description: "Best value",
      price: Math.round(basePrice * 4),
      deliveryDays: Math.max(1, deliveryDays - 2),
      revisions: Math.max(revisions + 2, 5),
      features: [...features, "Priority support", "Extra revisions"].slice(0, 10),
    },
  ];
}

function publicFileMeta(row: Record<string, unknown>) {
  const objectPath = String(row.object_path || "");
  const downloadUrl = /^https:\/\//i.test(objectPath) ? objectPath : null;
  return {
    id: row.id,
    orderId: row.order_id,
    uploadedBy: row.uploaded_by,
    fileName: row.file_name,
    mimeType: row.mime_type ?? null,
    byteSize: row.byte_size ?? null,
    kind: row.kind,
    createdAt: row.created_at,
    // Absolute https delivery URLs are safe to expose; raw Wasabi keys stay hidden.
    downloadUrl,
  };
}

function listingCheckoutDisabled(_req: Request, res: Response): void {
  res.status(403).json({
    error: "Digital service checkout is disabled",
    code: "DIGITAL_CHECKOUT_DISABLED",
  });
}

const LISTING_ASSIST_SYSTEM = `You help Flexa digital freelancers write gig listings (design, dev, writing, marketing).
Reply in the requested language (en, fr, ht, es). Return JSON only:
{
  "title": string,
  "description": string (max 1200 chars),
  "category": string|null,
  "subcategory": string|null,
  "keywords": string[],
  "packageBasic": { "title": string, "description": string },
  "packageStandard": { "title": string, "description": string },
  "packagePremium": { "title": string, "description": string }
}
Never invent credentials, guaranteed results, or pricing. Base suggestions on seller notes only.`;

router.use("/services/digital", digitalLimiter);
router.use("/services/hub", digitalLimiter);

router.get("/services/hub", (_req, res) => {
  res.json({
    sections: [
      { id: "local", path: "/services" },
      { id: "digital", path: "/services/digital" },
    ],
  });
});

router.post("/services/digital/checkout", requireAuth, listingCheckoutDisabled);
router.post("/services/digital/orders/:id/checkout", requireAuth, listingCheckoutDisabled);
router.post("/services/digital/orders/:id/pay", requireAuth, listingCheckoutDisabled);
router.post("/services/digital/listings/:id/checkout", requireAuth, listingCheckoutDisabled);

/** Resolve numeric id or @username for digital provider profiles */
async function resolveDigitalProviderUserId(rawParam: string): Promise<number | null> {
  const raw = String(rawParam || "").trim().replace(/^@+/, "");
  if (!raw) return null;
  const asNum = Number(raw);
  if (Number.isFinite(asNum) && asNum > 0 && String(asNum) === raw) return asNum;
  const handle = normalizeUsername(raw);
  if (!handle) return null;
  const row = rowOne(await db.execute(sql`
    SELECT id FROM users WHERE lower(username) = ${handle} LIMIT 1
  `));
  const id = Number(row?.id);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function mapPortfolioProject(r: Record<string, unknown>) {
  const images = Array.isArray(r.images) ? (r.images as string[]) : [];
  return {
    id: Number(r.id),
    userId: Number(r.user_id),
    title: String(r.title ?? ""),
    description: String(r.description ?? ""),
    images: images.filter(Boolean),
    status: String(r.status ?? "published"),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** GET /services/digital/profiles/:userId — public freelancer card (id or @username) */
function visibleProvider(viewer: number | undefined, seller = sql`l.seller_id`) {
  return viewer ? sql`NOT EXISTS (SELECT 1 FROM user_blocks b
    WHERE (b.blocker_id = ${viewer} AND b.blocked_id = ${seller})
       OR (b.blocked_id = ${viewer} AND b.blocker_id = ${seller}))` : sql`TRUE`;
}

router.get("/services/digital/profiles/:userId", optionalAuth, async (req, res): Promise<void> => {
  const userId = await resolveDigitalProviderUserId(String(req.params.userId || ""));
  if (!userId) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }
  try {
    const user = rowOne(await db.execute(sql`
      SELECT id, name, username, avatar, country, created_at
      FROM users WHERE id = ${userId} AND NOT is_banned AND ${visibleProvider(req.userId, sql`users.id`)} LIMIT 1
    `));
    if (!user) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }
    const profile = rowOne(await db.execute(sql`
      SELECT * FROM digital_freelancer_profiles WHERE user_id = ${userId} LIMIT 1
    `));
    const isOwner = (req.userId ?? 0) === userId;
    if (profile && profile.is_public === false && !isOwner) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }
    const hasPublicGig = rowOne(await db.execute(sql`
      SELECT id FROM digital_service_listings
      WHERE seller_id = ${userId} AND status = 'published'
      LIMIT 1
    `));
    if (!profile && !hasPublicGig && !isOwner) {
      res.status(404).json({ error: "Profile not found" });
      return;
    }
    const stats = rowOne(await db.execute(sql`
      SELECT
        (
          SELECT COUNT(*)::int FROM digital_service_orders o
          WHERE o.seller_id = ${userId} AND o.status IN ('completed', 'delivered')
        ) AS completed_orders,
        (
          SELECT COALESCE(AVG(r.rating)::float, 0)
          FROM digital_service_reviews r
          INNER JOIN digital_service_listings l ON l.id = r.listing_id
          WHERE l.seller_id = ${userId}
        ) AS avg_rating,
        (
          SELECT COUNT(*)::int
          FROM digital_service_reviews r
          INNER JOIN digital_service_listings l ON l.id = r.listing_id
          WHERE l.seller_id = ${userId}
        ) AS review_count,
        (
          SELECT MIN(l.created_at) FROM digital_service_listings l WHERE l.seller_id = ${userId}
        ) AS first_listing_at
    `));
    const completed = Number(stats?.completed_orders) || 0;
    const displayName =
      clampText(profile?.display_name, 120) ||
      clampText(user.name, 120) ||
      "Provider";
    const usernameRaw = clampText(user.username, 80).replace(/^@/, "");
    const username =
      usernameRaw ||
      displayName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "")
        .slice(0, 24) ||
      `user${userId}`;
    res.json({
      userId,
      displayName,
      username,
      headline: profile?.headline ?? null,
      bio: profile?.bio ?? "",
      skills: profile?.skills ?? [],
      languages: profile?.languages ?? [],
      country: profile?.country ?? user.country ?? null,
      professionalCategory: profile?.professional_category ?? null,
      locationPublic: profile?.location_public ?? null,
      availability: profile?.availability ?? null,
      experienceText: profile?.experience_text ?? null,
      portfolioUrls: profile?.portfolio_urls ?? [],
      avatarUrl: profile?.avatar_url || user.avatar || null,
      coverPhotoUrl: profile?.cover_photo_url || null,
      coverPosition:
        profile?.cover_position != null ? Number(profile.cover_position) : 0.5,
      isPublic: profile ? profile.is_public !== false : true,
      isOwner,
      sellerLevel: sellerLevelFromOrders(completed),
      sellerCompletedOrders: completed,
      avgRating: Number(stats?.avg_rating) || 0,
      reviewCount: Number(stats?.review_count) || 0,
      memberSince: profile?.created_at || stats?.first_listing_at || user.created_at,
      updatedAt: profile?.updated_at || user.created_at,
    });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital profile fetch failed");
    res.status(503).json({ error: "Digital profiles unavailable" });
  }
});

/** Aggregated reviews across a seller's digital listings */
router.get("/services/digital/profiles/:userId/reviews", optionalAuth, async (req, res): Promise<void> => {
  const userId = await resolveDigitalProviderUserId(String(req.params.userId || ""));
  if (!userId) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }
  try {
    const rows = rowsOf(await db.execute(sql`
      SELECT r.id, r.rating, r.comment, r.created_at, u.name AS reviewer_name, l.title AS listing_title
      FROM digital_service_reviews r
      INNER JOIN digital_service_listings l ON l.id = r.listing_id
      LEFT JOIN users u ON u.id = r.reviewer_id
      WHERE l.seller_id = ${userId}
      ORDER BY r.created_at DESC
      LIMIT 50
    `));
    const avg =
      rows.length > 0
        ? rows.reduce((s, r) => s + (Number(r.rating) || 0), 0) / rows.length
        : 0;
    const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    for (const r of rows) {
      const star = Math.min(5, Math.max(1, Math.round(Number(r.rating) || 0)));
      distribution[String(star)] = (distribution[String(star)] || 0) + 1;
    }
    res.json({
      avgRating: avg,
      reviewCount: rows.length,
      distribution,
      reviews: rows.map((r) => ({
        id: r.id,
        rating: Number(r.rating) || 0,
        comment: r.comment,
        createdAt: r.created_at,
        reviewerName: r.reviewer_name,
        listingTitle: r.listing_title,
      })),
    });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital profile reviews failed");
    res.json({ avgRating: 0, reviewCount: 0, distribution: {}, reviews: [] });
  }
});

/** Published portfolio projects for a digital provider (separate from gig images) */
router.get("/services/digital/profiles/:userId/portfolio", optionalAuth, async (req, res): Promise<void> => {
  const userId = await resolveDigitalProviderUserId(String(req.params.userId || ""));
  if (!userId) {
    res.status(400).json({ error: "Invalid user id" });
    return;
  }
  try {
    const isOwner = (req.userId ?? 0) === userId;
    const rows = rowsOf(await db.execute(sql`
      SELECT * FROM digital_portfolio_projects
      WHERE user_id = ${userId}
        ${isOwner ? sql`` : sql`AND status = 'published'`}
      ORDER BY updated_at DESC
      LIMIT 60
    `));
    res.json({ projects: rows.map((r) => mapPortfolioProject(r)) });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital portfolio list failed");
    res.json({ projects: [] });
  }
});

router.post("/services/digital/portfolio", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const title = clampText(req.body?.title, 160);
  const description = clampText(req.body?.description, 4000);
  const images = clampStringArray(req.body?.images, 12, 500);
  if (!title && images.length === 0) {
    res.status(400).json({ error: "Title or image required" });
    return;
  }
  try {
    const imgArr = pgTextArray(images);
    const row = rowOne(await db.execute(sql`
      INSERT INTO digital_portfolio_projects (user_id, title, description, images, status, updated_at)
      VALUES (${userId}, ${title}, ${description}, ${imgArr}, 'published', NOW())
      RETURNING *
    `));
    res.status(201).json({ project: row ? mapPortfolioProject(row) : null });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital portfolio create failed");
    res.status(500).json({ error: "Could not create portfolio project" });
  }
});

router.put("/services/digital/portfolio/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id < 1) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const title = clampText(req.body?.title, 160);
  const description = clampText(req.body?.description, 4000);
  const images = clampStringArray(req.body?.images, 12, 500);
  const status = clampText(req.body?.status, 24) || "published";
  try {
    const imgArr = pgTextArray(images);
    const row = rowOne(await db.execute(sql`
      UPDATE digital_portfolio_projects
      SET title = ${title},
          description = ${description},
          images = ${imgArr},
          status = ${status === "draft" ? "draft" : "published"},
          updated_at = NOW()
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING *
    `));
    if (!row) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ project: mapPortfolioProject(row) });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital portfolio update failed");
    res.status(500).json({ error: "Could not update portfolio project" });
  }
});

router.delete("/services/digital/portfolio/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id < 1) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  try {
    const row = rowOne(await db.execute(sql`
      DELETE FROM digital_portfolio_projects
      WHERE id = ${id} AND user_id = ${userId}
      RETURNING id
    `));
    if (!row) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital portfolio delete failed");
    res.status(500).json({ error: "Could not delete portfolio project" });
  }
});

router.get("/services/digital/profile/me", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  try {
    const profile = rowOne(await db.execute(sql`
      SELECT * FROM digital_freelancer_profiles WHERE user_id = ${userId} LIMIT 1
    `));
    res.json({ profile: profile ?? null });
  } catch {
    res.json({ profile: null });
  }
});

router.put("/services/digital/profile", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
  const usernameProvided = has("username");

  try {
    const existing = rowOne(await db.execute(sql`
      SELECT *
      FROM digital_freelancer_profiles WHERE user_id = ${userId} LIMIT 1
    `));
    const displayName = clampText(has("displayName") ? body.displayName : existing?.display_name ?? req.user?.name, 120);
    if (displayName.length < 2) {
      res.status(400).json({ error: "displayName required" });
      return;
    }
    if (usernameProvided) {
      const next = normalizeUsername(String(body.username ?? ""));
      if (!next || !isValidUsernameCandidate(String(body.username ?? ""))) {
        res.status(400).json({ error: "Username must be 3–30 characters: a-z, 0-9, underscore" });
        return;
      }
      const taken = rowOne(await db.execute(sql`
        SELECT id FROM users
        WHERE lower(username) = ${next} AND id <> ${userId}
        LIMIT 1
      `));
      if (taken) {
        res.status(409).json({ error: "Username already taken" });
        return;
      }
      await db.execute(sql`
        UPDATE users SET username = ${next} WHERE id = ${userId}
      `);
    }

    // Preserve unspecified fields so cover/avatar-only updates do not wipe bio/skills.
    const headline = has("headline")
      ? clampText(body.headline, 200) || null
      : ((existing?.headline as string | null) ?? null);
    const bio = has("bio")
      ? clampText(body.bio, 4000)
      : String(existing?.bio ?? "");
    const skills = has("skills")
      ? clampStringArray(body.skills, 24, 80)
      : Array.isArray(existing?.skills)
        ? (existing.skills as string[])
        : [];
    const languages = has("languages")
      ? clampStringArray(body.languages, 12, 16)
      : Array.isArray(existing?.languages)
        ? (existing.languages as string[])
        : [];
    const country = has("country")
      ? clampText(body.country, 80) || null
      : ((existing?.country as string | null) ??
        (clampText(req.user?.country, 80) || null));
    const professionalCategory = has("professionalCategory")
      ? clampText(body.professionalCategory, 120) || null
      : ((existing?.professional_category as string | null) ?? null);
    const locationPublic = has("locationPublic")
      ? clampText(body.locationPublic, 160) || null
      : ((existing?.location_public as string | null) ?? null);
    const availability = has("availability")
      ? clampText(body.availability, 160) || null
      : ((existing?.availability as string | null) ?? null);
    const experienceText = has("experienceText")
      ? clampText(body.experienceText, 400) || null
      : ((existing?.experience_text as string | null) ?? null);
    const portfolioUrls = has("portfolioUrls")
      ? clampStringArray(body.portfolioUrls, 12, 2000)
      : Array.isArray(existing?.portfolio_urls)
        ? (existing.portfolio_urls as string[])
        : [];
    const avatarUrl = has("avatarUrl")
      ? clampText(body.avatarUrl, 2000) || null
      : ((existing?.avatar_url as string | null) ?? null);
    const coverPhotoUrl = has("coverPhotoUrl")
      ? clampText(body.coverPhotoUrl, 2000) || null
      : ((existing?.cover_photo_url as string | null) ?? null);
    const coverPositionRaw = Number(body.coverPosition);
    const coverPosition = Number.isFinite(coverPositionRaw)
      ? Math.min(1, Math.max(0, coverPositionRaw))
      : null;
    const nextCoverPos =
      coverPosition != null
        ? coverPosition
        : existing?.cover_position != null
          ? Number(existing.cover_position)
          : 0.5;
    const isPublic = has("isPublic") ? body.isPublic !== false : existing?.is_public !== false;
    const skillsArr = pgTextArray(skills);
    const languagesArr = pgTextArray(languages);
    const portfolioArr = pgTextArray(portfolioUrls);
    await db.execute(sql`
      INSERT INTO digital_freelancer_profiles
        (user_id, display_name, headline, bio, skills, languages, country, portfolio_urls, avatar_url,
         cover_photo_url, cover_position, professional_category, location_public, availability,
         experience_text, is_public, updated_at)
      VALUES
        (${userId}, ${displayName}, ${headline}, ${bio}, ${skillsArr}, ${languagesArr},
         ${country}, ${portfolioArr}, ${avatarUrl}, ${coverPhotoUrl}, ${nextCoverPos},
         ${professionalCategory}, ${locationPublic}, ${availability}, ${experienceText},
         ${isPublic}, NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        display_name = CASE WHEN ${has("displayName")} THEN EXCLUDED.display_name ELSE digital_freelancer_profiles.display_name END,
        headline = CASE WHEN ${has("headline")} THEN EXCLUDED.headline ELSE digital_freelancer_profiles.headline END,
        bio = CASE WHEN ${has("bio")} THEN EXCLUDED.bio ELSE digital_freelancer_profiles.bio END,
        skills = CASE WHEN ${has("skills")} THEN EXCLUDED.skills ELSE digital_freelancer_profiles.skills END,
        languages = CASE WHEN ${has("languages")} THEN EXCLUDED.languages ELSE digital_freelancer_profiles.languages END,
        country = CASE WHEN ${has("country")} THEN EXCLUDED.country ELSE digital_freelancer_profiles.country END,
        portfolio_urls = CASE WHEN ${has("portfolioUrls")} THEN EXCLUDED.portfolio_urls ELSE digital_freelancer_profiles.portfolio_urls END,
        avatar_url = CASE WHEN ${has("avatarUrl")} THEN EXCLUDED.avatar_url ELSE digital_freelancer_profiles.avatar_url END,
        cover_photo_url = CASE WHEN ${has("coverPhotoUrl")} THEN EXCLUDED.cover_photo_url ELSE digital_freelancer_profiles.cover_photo_url END,
        cover_position = CASE WHEN ${coverPosition != null} THEN EXCLUDED.cover_position ELSE digital_freelancer_profiles.cover_position END,
        professional_category = CASE WHEN ${has("professionalCategory")} THEN EXCLUDED.professional_category ELSE digital_freelancer_profiles.professional_category END,
        location_public = CASE WHEN ${has("locationPublic")} THEN EXCLUDED.location_public ELSE digital_freelancer_profiles.location_public END,
        availability = CASE WHEN ${has("availability")} THEN EXCLUDED.availability ELSE digital_freelancer_profiles.availability END,
        experience_text = CASE WHEN ${has("experienceText")} THEN EXCLUDED.experience_text ELSE digital_freelancer_profiles.experience_text END,
        is_public = CASE WHEN ${has("isPublic")} THEN EXCLUDED.is_public ELSE digital_freelancer_profiles.is_public END,
        updated_at = NOW()
    `);
    const profile = rowOne(await db.execute(sql`
      SELECT * FROM digital_freelancer_profiles WHERE user_id = ${userId} LIMIT 1
    `));
    res.json({ profile });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital profile upsert failed");
    // Avoid 503 — App Platform HTML-wraps gateway-class statuses.
    res.status(500).json({
      error: "Could not save profile",
      detail: String((err as Error)?.message ?? "").slice(0, 200) || undefined,
    });
  }
});

/** Cover-only save: do not mutate identity, visibility, skills, or other profile fields. */
router.patch("/services/digital/profile/cover", requireAuth, async (req, res): Promise<void> => {
  const raw = req.body?.coverPhotoUrl;
  const coverPhotoUrl = typeof raw === "string" ? raw.trim() : "";
  let valid = false;
  if (coverPhotoUrl.length <= 2000 && coverPhotoUrl) {
    try {
      const parsed = new URL(coverPhotoUrl, "https://flexamarket.com");
      valid = !parsed.username && !parsed.password && (
        (/^https:\/\//i.test(coverPhotoUrl) && parsed.protocol === "https:" && !!parsed.hostname) ||
        (coverPhotoUrl.startsWith("/api/storage/") && parsed.origin === "https://flexamarket.com" && parsed.pathname.startsWith("/api/storage/"))
      );
    } catch { /* invalid URL */ }
  }
  if (!valid) {
    res.status(400).json({ error: "Invalid cover photo URL" });
    return;
  }
  try {
    const profile = rowOne(await db.execute(sql`
      UPDATE digital_freelancer_profiles
      SET cover_photo_url = ${coverPhotoUrl}, cover_position = 0.5, updated_at = NOW()
      WHERE user_id = ${req.userId!}
      RETURNING user_id, cover_photo_url, cover_position
    `));
    if (!profile) {
      res.status(404).json({ error: "Provider profile not found" });
      return;
    }
    res.json({ profile });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital profile cover update failed");
    res.status(500).json({ error: "Could not update cover" });
  }
});

/** Persist provider favorites for digital freelancer profiles */
router.get("/services/digital/favorites/providers", requireAuth, async (req, res): Promise<void> => {
  try {
    const rows = rowsOf(await db.execute(sql`
      SELECT provider_id FROM digital_provider_favorites
      WHERE user_id = ${req.userId!}
      ORDER BY created_at DESC
      LIMIT 200
    `));
    res.json({ providerIds: rows.map((r) => Number(r.provider_id)).filter((n) => n > 0) });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital provider favorites list failed");
    res.json({ providerIds: [] });
  }
});

router.post("/services/digital/providers/:userId/favorite", requireAuth, async (req, res): Promise<void> => {
  const providerId = Number(req.params.userId);
  if (!Number.isFinite(providerId) || providerId < 1) {
    res.status(400).json({ error: "Invalid provider" });
    return;
  }
  if (providerId === req.userId) {
    res.status(400).json({ error: "Cannot favorite yourself" });
    return;
  }
  try {
    await db.execute(sql`
      INSERT INTO digital_provider_favorites (user_id, provider_id)
      VALUES (${req.userId!}, ${providerId})
      ON CONFLICT (user_id, provider_id) DO NOTHING
    `);
    res.json({ ok: true });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital provider favorite failed");
    res.status(500).json({ error: "Could not save favorite" });
  }
});

router.delete("/services/digital/providers/:userId/favorite", requireAuth, async (req, res): Promise<void> => {
  const providerId = Number(req.params.userId);
  if (!Number.isFinite(providerId) || providerId < 1) {
    res.status(400).json({ error: "Invalid provider" });
    return;
  }
  try {
    await db.execute(sql`
      DELETE FROM digital_provider_favorites
      WHERE user_id = ${req.userId!} AND provider_id = ${providerId}
    `);
    res.json({ ok: true });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital provider unfavorite failed");
    res.status(500).json({ error: "Could not remove favorite" });
  }
});

router.get("/services/digital/listings", optionalAuth, async (req, res): Promise<void> => {
  const q = clampText(req.query.q, 200);
  const category = clampText(req.query.category, 120);
  const categorySlugs = digitalCategoryFilterSlugs(category);
  const categoryTerms = categorySlugs.flatMap((slug) => digitalCategorySearchTerms(slug));
  // Digital (Fiverr) gigs are worldwide — no country gate on browse (matchesServiceGeography).
  const limit = Math.min(40, Math.max(1, Number(req.query.limit) || 20));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const sellerId = Number(req.query.sellerId);
  if (req.query.mine === "1" && !req.userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  const mine = req.query.mine === "1" && req.userId;

  try {
    const pat = q ? `%${q.replace(/[%_\\]/g, "\\$&")}%` : null;
    const categoryPatterns = (categoryTerms.length ? categoryTerms : category ? [category] : [])
      .map((term) => `%${term.replace(/[%_\\]/g, "\\$&")}%`);
    const rows = rowsOf(await db.execute(sql`
      SELECT l.*, u.name AS seller_name, u.avatar AS seller_avatar,
        (
          SELECT MIN(p.price_cents)
          FROM digital_service_packages p
          WHERE p.listing_id = l.id
        ) AS starting_price_cents,
        (
          SELECT p.currency
          FROM digital_service_packages p
          WHERE p.listing_id = l.id
          ORDER BY p.price_cents ASC
          LIMIT 1
        ) AS starting_currency,
        (
          SELECT COALESCE(AVG(r.rating)::float, 0)
          FROM digital_service_reviews r
          WHERE r.listing_id = l.id
        ) AS avg_rating,
        (
          SELECT COUNT(*)::int
          FROM digital_service_reviews r
          WHERE r.listing_id = l.id
        ) AS review_count,
        (
          SELECT COUNT(*)::int
          FROM digital_service_orders o
          WHERE o.seller_id = l.seller_id
            AND o.status IN ('completed', 'delivered')
        ) AS seller_completed_orders
      FROM digital_service_listings l
      LEFT JOIN users u ON u.id = l.seller_id
      WHERE
        ${mine
          ? sql`l.seller_id = ${req.userId!} AND COALESCE(l.status, '') <> 'deleted'`
          : sql`l.status = 'published'`}
        AND NOT u.is_banned AND ${visibleProvider(req.userId)}
        ${pat ? sql`AND (l.title ILIKE ${pat} OR COALESCE(l.description, '') ILIKE ${pat} OR COALESCE(l.category, '') ILIKE ${pat})` : sql``}
        ${categoryPatterns.length
          ? sql`AND (${sql.join(
              categoryPatterns.map((pat) => sql`(COALESCE(l.category, '') ILIKE ${pat} OR COALESCE(l.subcategory, '') ILIKE ${pat})`),
              sql` OR `,
            )})`
          : sql``}
        ${Number.isFinite(sellerId) && sellerId > 0 ? sql`AND l.seller_id = ${sellerId}` : sql``}
      ORDER BY l.updated_at DESC
      LIMIT ${limit}
      OFFSET ${offset}
    `));
    res.json({
      listings: rows.map((l) => ({
        id: l.id,
        sellerId: l.seller_id,
        sellerName: l.seller_name,
        sellerAvatar: l.seller_avatar,
        title: l.title,
        description: l.description,
        category: l.category,
        subcategory: l.subcategory,
        keywords: l.keywords ?? [],
        coverImage: l.cover_image,
        gallery: l.gallery ?? [],
        country: l.country,
        language: l.language,
        status: l.status,
        checkoutEnabled: false,
        updatedAt: l.updated_at,
        startingPriceCents:
          l.starting_price_cents != null ? Number(l.starting_price_cents) : null,
        startingCurrency: l.starting_currency || "USD",
        avgRating: Number(l.avg_rating) || 0,
        reviewCount: Number(l.review_count) || 0,
        sellerLevel: sellerLevelFromOrders(Number(l.seller_completed_orders) || 0),
        sellerCompletedOrders: Number(l.seller_completed_orders) || 0,
      })),
      limit,
      offset,
      hasMore: rows.length >= limit,
    });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital listings list failed");
    res.status(500).json({ error: "Could not load digital listings" });
  }
});
router.get("/services/digital/listings/:id", optionalAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }
  try {
    const listing = rowOne(await db.execute(sql`
      SELECT l.*, u.name AS seller_name, u.avatar AS seller_avatar, u.username AS seller_username,
        (
          SELECT COALESCE(AVG(r.rating)::float, 0)
          FROM digital_service_reviews r
          WHERE r.listing_id = l.id
        ) AS avg_rating,
        (
          SELECT COUNT(*)::int
          FROM digital_service_reviews r
          WHERE r.listing_id = l.id
        ) AS review_count,
        (
          SELECT COUNT(*)::int
          FROM digital_service_orders o
          WHERE o.seller_id = l.seller_id
            AND o.status IN ('completed', 'delivered')
        ) AS seller_completed_orders,
        (
          SELECT MIN(p.price_cents)
          FROM digital_service_packages p
          WHERE p.listing_id = l.id
        ) AS starting_price_cents,
        (
          SELECT p.currency
          FROM digital_service_packages p
          WHERE p.listing_id = l.id
          ORDER BY p.price_cents ASC
          LIMIT 1
        ) AS starting_currency
      FROM digital_service_listings l
      LEFT JOIN users u ON u.id = l.seller_id
      WHERE l.id = ${id}
        AND COALESCE(l.status, '') <> 'deleted'
        AND NOT u.is_banned AND ${visibleProvider(req.userId)}
        AND (l.status = 'published' OR l.seller_id = ${req.userId ?? 0})
      LIMIT 1
    `));
    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    let packages = rowsOf(await db.execute(sql`
      SELECT id, tier, title, description, price_cents, currency, delivery_days, revisions, features
      FROM digital_service_packages
      WHERE listing_id = ${id}
      ORDER BY CASE tier WHEN 'basic' THEN 1 WHEN 'standard' THEN 2 WHEN 'premium' THEN 3 ELSE 4 END
    `));
    // Gigs created before package seeding: backfill Basic/Standard/Premium once.
    if (!packages.length) {
      try {
        const title = clampText(listing.title, 200) || "Gig";
        await upsertListingPackages(id, defaultPackagesFromBody({}, title));
        packages = rowsOf(await db.execute(sql`
          SELECT id, tier, title, description, price_cents, currency, delivery_days, revisions, features
          FROM digital_service_packages
          WHERE listing_id = ${id}
          ORDER BY CASE tier WHEN 'basic' THEN 1 WHEN 'standard' THEN 2 WHEN 'premium' THEN 3 ELSE 4 END
        `));
      } catch (pkgErr) {
        logger.warn(
          { err: (pkgErr as Error).message, listingId: id },
          "digital listing package backfill failed",
        );
      }
    }
    const reviews = rowsOf(await db.execute(sql`
      SELECT r.id, r.rating, r.comment, r.created_at, u.name AS reviewer_name
      FROM digital_service_reviews r
      LEFT JOIN users u ON u.id = r.reviewer_id
      WHERE r.listing_id = ${id}
      ORDER BY r.created_at DESC
      LIMIT 20
    `));
    const packagePrices = packages
      .map((p) => Number(p.price_cents) || 0)
      .filter((n) => n > 0);
    const startingPriceCents =
      packagePrices.length > 0
        ? Math.min(...packagePrices)
        : listing.starting_price_cents != null
          ? Number(listing.starting_price_cents)
          : null;
    const moderation = listing.status === "rejected" && Number(listing.seller_id) === req.userId
      ? rowOne<{ details: string }>(await db.execute(sql`SELECT details FROM admin_logs WHERE target_type = 'digital_service_listing' AND target_id = ${id} AND action = 'digital_service_listing_reject' ORDER BY id DESC LIMIT 1`)) : null;
    res.json({
      listing: {
        rejectionReason: moderation?.details ?? null,
        ...listing,
        sellerId: listing.seller_id,
        sellerName: listing.seller_name,
        sellerAvatar: listing.seller_avatar,
        sellerUsername: listing.seller_username || null,
        categorySlug: resolveDigitalCategorySlug(String(listing.category || "")) || resolveDigitalCategorySlug(String(listing.subcategory || "")),
        checkoutEnabled: false,
        avgRating: Number(listing.avg_rating) || 0,
        reviewCount: Number(listing.review_count) || 0,
        sellerLevel: sellerLevelFromOrders(Number(listing.seller_completed_orders) || 0),
        sellerCompletedOrders: Number(listing.seller_completed_orders) || 0,
        startingPriceCents:
          startingPriceCents != null && Number.isFinite(startingPriceCents) && startingPriceCents > 0
            ? startingPriceCents
            : null,
        startingCurrency: listing.starting_currency || packages[0]?.currency || "USD",
      },
      packages: packages.map((p) => ({
        ...p,
        price: Number(p.price_cents) / 100,
      })),
      reviews: reviews.map((r) => ({
        id: r.id,
        rating: Number(r.rating) || 0,
        comment: r.comment,
        createdAt: r.created_at,
        reviewerName: r.reviewer_name,
      })),
    });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital listing fetch failed");
    res.status(503).json({ error: "Listing unavailable" });
  }
});

router.post("/services/digital/listings", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const title = clampText(req.body?.title, 200);
  if (title.length < 3) {
    res.status(400).json({ error: "title required" });
    return;
  }
  const description = clampText(req.body?.description, 8000);
  const categoryRaw = clampText(req.body?.category, 120) || null;
  const category = resolveDigitalCategorySlug(categoryRaw) || categoryRaw;
  const subcategory = clampText(req.body?.subcategory, 120) || null;
  const keywords = clampStringArray(req.body?.keywords, 20, 80);
  const coverImage = clampText(req.body?.coverImage, 500) || null;
  const gallery = clampStringArray(req.body?.gallery, 12, 500);
  const country = clampText(req.body?.country ?? req.user?.country, 80) || null;
  const language = clampText(req.body?.language ?? "en", 8).toLowerCase();

  try {
    const keywordsArr = pgTextArray(keywords);
    const galleryArr = pgTextArray(gallery);
    // Checkout stays disabled. Discovery visibility uses status=published when the
    // seller saved a cover + title (Créer gig). Explicit status=draft still allowed.
    const requested = clampText(req.body?.status, 32).toLowerCase();
    let status: "draft" | "published" | "paused" = "draft";
    if (requested === "draft" || requested === "paused" || requested === "published") {
      status = requested;
    } else if (coverImage && title.length >= 3) {
      status = "published";
    }
    const row = await db.transaction(async (tx) => {
      const row = rowOne<{ id: number }>(await tx.execute(sql`
        INSERT INTO digital_service_listings
          (seller_id, title, description, category, subcategory, keywords, cover_image, gallery,
           country, language, status, checkout_enabled)
        VALUES
          (${userId}, ${title}, ${description}, ${category}, ${subcategory}, ${keywordsArr},
           ${coverImage}, ${galleryArr}, ${country}, ${language}, ${status}, FALSE)
        RETURNING id
      `));
      if (!row) throw new Error("Listing insert failed");
      const incoming = Array.isArray(req.body?.packages) ? req.body.packages : [];
      const packages = incoming.length ? incoming : defaultPackagesFromBody(req.body ?? {}, title);
      await upsertListingPackages(row.id, packages, tx);
      return row;
    });
    res.status(201).json({ id: row?.id, status });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital listing create failed");
    res.status(500).json({ error: "Could not create listing" });
  }
});

router.patch("/services/digital/listings/:id", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.userId!;
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }
  const owner = rowOne<{ seller_id: number; status: string }>(await db.execute(sql`
    SELECT seller_id, status FROM digital_service_listings WHERE id = ${id} LIMIT 1
  `));
  if (!owner || owner.seller_id !== userId || owner.status === "deleted") {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const title = req.body?.title != null ? clampText(req.body.title, 200) : null;
  const description = req.body?.description != null ? clampText(req.body.description, 8000) : null;
  const categoryProvided = Object.prototype.hasOwnProperty.call(req.body ?? {}, "category");
  const subcategoryProvided = Object.prototype.hasOwnProperty.call(req.body ?? {}, "subcategory");
  const coverProvided = Object.prototype.hasOwnProperty.call(req.body ?? {}, "coverImage");
  const countryProvided = Object.prototype.hasOwnProperty.call(req.body ?? {}, "country");
  const categoryInput = categoryProvided ? clampText(req.body.category, 120) || null : null;
  const category = categoryInput ? (resolveDigitalCategorySlug(categoryInput) || categoryInput) : null;
  const subcategory = subcategoryProvided ? clampText(req.body.subcategory, 120) || null : null;
  const keywords = req.body?.keywords != null ? clampStringArray(req.body.keywords, 20, 80) : null;
  const coverImage = coverProvided ? clampText(req.body.coverImage, 500) || null : null;
  const gallery = req.body?.gallery != null ? clampStringArray(req.body.gallery, 12, 500) : null;
  const country = countryProvided ? clampText(req.body.country, 80) || null : null;
  const language = req.body?.language != null ? clampText(req.body.language, 8) : null;
  const status = req.body?.status != null ? clampText(req.body.status, 32) : null;
  if (status && !["draft", "published", "paused", "deleted"].includes(status)) {
    res.status(400).json({ error: "Invalid status" });
    return;
  }

  if (owner.status === "rejected" && status && !["draft", "deleted"].includes(status)) {
    res.status(409).json({ error: "Rejected listing requires admin approval. Save corrections as a draft.", code: "DIGITAL_REVIEW_REQUIRED" });
    return;
  }

  try {
    const keywordsArr = keywords != null ? pgTextArray(keywords) : null;
    const galleryArr = gallery != null ? pgTextArray(gallery) : null;
    // Build SET fragments so we never pass JS `undefined` into sql`` (breaks neon/drizzle).
    const sets = [sql`checkout_enabled = FALSE`, sql`updated_at = NOW()`];
    if (title != null) sets.push(sql`title = ${title}`);
    if (description != null) sets.push(sql`description = ${description}`);
    if (categoryProvided) sets.push(sql`category = ${category}`);
    if (subcategoryProvided) sets.push(sql`subcategory = ${subcategory}`);
    if (keywordsArr != null) sets.push(sql`keywords = ${keywordsArr}`);
    if (coverProvided) sets.push(sql`cover_image = ${coverImage}`);
    if (galleryArr != null) sets.push(sql`gallery = ${galleryArr}`);
    if (countryProvided) sets.push(sql`country = ${country}`);
    if (language != null) sets.push(sql`language = ${language}`);
    if (status != null) sets.push(sql`status = CASE WHEN status = 'rejected' AND ${status} = 'draft' THEN 'rejected' ELSE ${status} END`);
    const basic = req.body?.basicPackage;
    if ((title != null && title.length < 3) || (basic != null &&
        (!Number.isInteger(basic.priceCents) || basic.priceCents < 1 || basic.priceCents > 50_000_000 ||
         !Number.isInteger(basic.deliveryDays) || basic.deliveryDays < 1 || basic.deliveryDays > 90))) {
      res.status(400).json({ error: "Invalid title, price or delivery time" });
      return;
    }
    const updated = await db.transaction(async (tx) => {
      const listing = rowOne<{title: string}>(await tx.execute(sql`
        UPDATE digital_service_listings SET ${sql.join(sets, sql`, `)}
        WHERE id = ${id} AND seller_id = ${userId} AND status <> 'deleted'
          AND (status <> 'rejected' OR ${status ?? ''} IN ('', 'draft', 'deleted'))
        RETURNING title
      `));
      if (!listing) return false;
      if (basic) {
        const features = pgTextArray(clampStringArray(basic.features, 20, 200));
        await tx.execute(sql`
          INSERT INTO digital_service_packages
            (listing_id, tier, title, price_cents, currency, delivery_days, revisions, features)
          VALUES (${id}, 'basic', ${listing.title}, ${basic.priceCents}, 'USD', ${basic.deliveryDays}, 1, ${features})
          ON CONFLICT (listing_id, tier) DO UPDATE SET
            price_cents = EXCLUDED.price_cents, delivery_days = EXCLUDED.delivery_days,
            features = EXCLUDED.features
        `);
      }
      return true;
    });
    if (!updated) {
      res.status(409).json({ error: "Listing changed or is no longer eligible. Refresh and try again." });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital listing patch failed");
    res.status(500).json({ error: "Could not update listing" });
  }
});

router.put("/services/digital/listings/:id/packages", requireAuth, async (req, res): Promise<void> => {
  const listingId = Number(req.params.id);
  const userId = req.userId!;
  if (!Number.isFinite(listingId)) {
    res.status(400).json({ error: "Invalid listing id" });
    return;
  }
  const owner = rowOne<{ seller_id: number }>(await db.execute(sql`
    SELECT seller_id FROM digital_service_listings WHERE id = ${listingId} AND status <> 'deleted' LIMIT 1
  `));
  if (!owner || owner.seller_id !== userId) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const packages = Array.isArray(req.body?.packages) ? req.body.packages : [];
  if (!packages.length) {
    res.status(400).json({ error: "packages array required" });
    return;
  }

  try {
    await upsertListingPackages(listingId, packages);
    res.json({ ok: true });
  } catch (err) {
    logger.warn({ err: (err as Error).message }, "digital packages upsert failed");
    res.status(500).json({ error: "Could not save packages" });
  }
});

router.get("/services/digital/listings/:id/packages", optionalAuth, async (req, res): Promise<void> => {
  const listingId = Number(req.params.id);
  const packages = rowsOf(await db.execute(sql`
    SELECT p.* FROM digital_service_packages p
    JOIN digital_service_listings l ON l.id = p.listing_id
    JOIN users u ON u.id = l.seller_id
    WHERE p.listing_id = ${listingId} AND l.status <> 'deleted'
      AND (l.status = 'published' OR l.seller_id = ${req.userId ?? 0})
      AND NOT u.is_banned AND ${visibleProvider(req.userId)}
    ORDER BY CASE p.tier WHEN 'basic' THEN 1 WHEN 'standard' THEN 2 WHEN 'premium' THEN 3 ELSE 4 END
  `));
  res.json({
    packages: packages.map((p) => ({ ...p, price: Number(p.price_cents) / 100 })),
  });
});

router.post("/services/digital/custom-offers", requireAuth, async (req, res): Promise<void> => {
  const sellerId = req.userId!;
  const buyerId = Number(req.body?.buyerId);
  const listingId = req.body?.listingId != null ? Number(req.body.listingId) : null;
  const title = clampText(req.body?.title, 200);
  if (!Number.isFinite(buyerId) || buyerId < 1 || title.length < 2) {
    res.status(400).json({ error: "buyerId and title required" });
    return;
  }
  if (buyerId === sellerId) {
    res.status(400).json({ error: "Cannot offer to yourself" });
    return;
  }

  const description = clampText(req.body?.description, 4000);
  const priceCents = Math.max(0, Math.min(50_000_000, Number(req.body?.priceCents) || 0));
  const currency = clampText(req.body?.currency ?? "USD", 8) || "USD";
  const deliveryDays = Math.max(1, Math.min(90, Number(req.body?.deliveryDays) || 7));
  const revisions = Math.max(0, Math.min(99, Number(req.body?.revisions) || 1));

  const row = rowOne<{ id: number }>(await db.execute(sql`
    INSERT INTO digital_custom_offers
      (listing_id, seller_id, buyer_id, title, description, price_cents, currency, delivery_days, revisions)
    VALUES
      (${listingId}, ${sellerId}, ${buyerId}, ${title}, ${description}, ${priceCents}, ${currency}, ${deliveryDays}, ${revisions})
    RETURNING id
  `));
  res.status(201).json({ id: row?.id, status: "pending" });
});

router.get("/services/digital/custom-offers", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const role = req.query.role === "seller" ? "seller" : "buyer";
  const rows = rowsOf(await db.execute(sql`
    SELECT * FROM digital_custom_offers
    WHERE ${role === "seller" ? sql`seller_id = ${userId}` : sql`buyer_id = ${userId}`}
    ORDER BY created_at DESC
    LIMIT 50
  `));
  res.json({ offers: rows });
});

router.patch("/services/digital/custom-offers/:id", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.userId!;
  const status = clampText(req.body?.status, 32);
  if (!["accepted", "declined", "cancelled"].includes(status)) {
    res.status(400).json({ error: "status must be accepted, declined, or cancelled" });
    return;
  }
  const offer = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT * FROM digital_custom_offers WHERE id = ${id} LIMIT 1
  `));
  if (!offer) {
    res.status(404).json({ error: "Offer not found" });
    return;
  }
  const isBuyer = Number(offer.buyer_id) === userId;
  const isSeller = Number(offer.seller_id) === userId;
  if (status === "accepted" || status === "declined") {
    if (!isBuyer) {
      res.status(403).json({ error: "Only the buyer can accept or decline" });
      return;
    }
  } else if (!isSeller) {
    res.status(403).json({ error: "Only the seller can cancel" });
    return;
  }
  await db.execute(sql`
    UPDATE digital_custom_offers SET status = ${status} WHERE id = ${id}
  `);
  res.json({ ok: true, status });
});

router.post("/services/digital/orders", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const buyerId = req.userId!;
  const requestedListingId = req.body?.listingId == null ? null : Number(req.body.listingId);
  const packageId = req.body?.packageId == null ? null : Number(req.body.packageId);
  const offerId = req.body?.offerId == null ? null : Number(req.body.offerId);
  const requirements = clampText(req.body?.requirements, 4000) || null;
  const key = req.get("Idempotency-Key") ?? null;
  if ((packageId === null) === (offerId === null) ||
      [requestedListingId, packageId, offerId].some(v => v != null && (!Number.isInteger(v) || v < 1 || v > 2147483647)) ||
      (key !== null && !/^[a-zA-Z0-9_-]{8,100}$/.test(key))) {
    res.status(400).json({ error: "Invalid digital order request" });
    return;
  }
  const result = await db.transaction(async (tx) => {
    // Serialize retries across API replicas, including legacy clients without a key.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(40215, ${buyerId}::int)`);
    const replay = digitalOrderReplayMode(key, offerId);
    const prior = rowOne<{
      id: number; package_id: number | null; offer_id: number | null; listing_id: number | null;
      requirements: string | null; status: string; amount_cents: number; currency: string;
    }>(await tx.execute(sql`
      SELECT * FROM digital_service_orders WHERE buyer_id = ${buyerId} AND (
        (${replay.matchRequestKey} AND request_key = ${key})
        OR (${replay.matchOffer} AND offer_id = ${offerId})
        OR (
          ${replay.matchRecentKeylessPackage}
          AND package_id = ${packageId}
          AND requirements IS NOT DISTINCT FROM ${requirements}
          AND status <> 'cancelled'
          AND created_at > NOW() - (${DIGITAL_KEYLESS_RETRY_SECONDS} * INTERVAL '1 second')
        )
      ) ORDER BY id DESC LIMIT 1
    `));
    if (prior) {
      if (prior.package_id !== packageId || prior.offer_id !== offerId ||
          prior.requirements !== requirements || (requestedListingId && prior.listing_id !== requestedListingId)) {
        return { error: "Order already exists with different details" };
      }
      return { id: prior.id, status: prior.status, amountCents: prior.amount_cents, currency: prior.currency, replay: true };
    }
    let listingId = requestedListingId;
    let sellerId: number | null = null;
    let amountCents = 0;
    let currency = "USD";
    let revisions = 0;
    let deadline: Date | null = null;

    if (packageId) {
      const pkg = rowOne<Record<string, unknown>>(await tx.execute(sql`
        SELECT p.*, l.seller_id, l.status AS listing_status
        FROM digital_service_packages p
        INNER JOIN digital_service_listings l ON l.id = p.listing_id
        WHERE p.id = ${packageId}
        LIMIT 1 FOR SHARE
      `));
      if (!pkg || pkg.listing_status !== "published") {
        return { error: "Invalid package" };
      }
      listingId = Number(pkg.listing_id);
      sellerId = Number(pkg.seller_id);
      amountCents = Number(pkg.price_cents);
      currency = String(pkg.currency || "USD");
      revisions = Number(pkg.revisions) || 0;
      const days = Number(pkg.delivery_days) || 3;
      deadline = new Date(Date.now() + days * 86400_000);
      if (requestedListingId && Number(pkg.listing_id) !== requestedListingId) {
        return { error: "package does not belong to listing" };
      }
    } else if (offerId) {
      const offer = rowOne<Record<string, unknown>>(await tx.execute(sql`
        SELECT * FROM digital_custom_offers WHERE id = ${offerId} AND buyer_id = ${buyerId} AND status = 'accepted' LIMIT 1 FOR SHARE
      `));
      if (!offer) {
        return { error: "Accepted custom offer required" };
      }
      listingId = offer.listing_id == null ? null : Number(offer.listing_id);
      sellerId = Number(offer.seller_id);
      amountCents = Number(offer.price_cents);
      currency = String(offer.currency || "USD");
      revisions = Number(offer.revisions) || 0;
      const days = Number(offer.delivery_days) || 7;
      deadline = new Date(Date.now() + days * 86400_000);
    } else {
      return { error: "packageId or offerId required" };
    }

    if (!sellerId || sellerId === buyerId) {
      return { error: "Invalid order parties" };
    }

    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 ||
        (req.body?.expectedAmountCents != null && amountCents !== req.body.expectedAmountCents) ||
        (req.body?.expectedCurrency != null && currency !== req.body.expectedCurrency)) {
      return { error: "Price changed or unavailable. Reload the service." };
    }
    const { commissionCents, sellerNetCents } = digitalAmounts(amountCents);
    const row = rowOne<{id: number}>(await tx.execute(sql`
      INSERT INTO digital_service_orders
        (listing_id, package_id, offer_id, seller_id, buyer_id, status, amount_cents, currency,
         delivery_deadline, revisions_remaining, requirements, request_key, commission_cents, seller_net_cents)
      VALUES (${listingId}, ${packageId}, ${offerId}, ${sellerId}, ${buyerId}, 'in_progress',
         ${amountCents}, ${currency}, ${deadline}, ${revisions}, ${requirements}, ${key},
         ${commissionCents}, ${sellerNetCents})
      RETURNING id
    `));
    return { id: row!.id, status: "in_progress", amountCents, currency, replay: false };
  });
  if ("error" in result) {
    res.status(400).json({ error: result.error });
    return;
  }
  res.status(result.replay ? 200 : 201).json({
    ...result, checkoutDisabled: true, code: "DIGITAL_CHECKOUT_DEFERRED",
    note: "No in-app payment was taken.",
  });
});

router.post("/services/digital/orders/:id/invoice", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const sellerId = req.userId!;
  const chatId = req.body?.conversationId == null ? null : Number(req.body.conversationId);
  if (![id, ...(chatId == null ? [] : [chatId])].every(v => Number.isInteger(v) && v > 0 && v <= 2147483647)) {
    res.status(400).json({ error: "Invalid order or conversation" });
    return;
  }
  const sent = await db.transaction(async tx => {
    const order = rowOne<{buyer_id: number; amount_cents: number; currency: string; invoice_conversation_id: number | null}>(
      await tx.execute(sql`
        SELECT o.* FROM digital_service_orders o
        JOIN digital_service_listings l ON l.id = o.listing_id
        WHERE o.id = ${id} AND o.seller_id = ${sellerId} AND l.seller_id = ${sellerId}
          AND l.status = 'published' AND o.amount_cents > 0
          AND o.status IN ('in_progress', 'revision_requested', 'delivered', 'completed')
        FOR UPDATE OF o FOR SHARE OF l
      `));
    if (!order) return null;
    if (order.invoice_conversation_id) {
      if (chatId && chatId !== order.invoice_conversation_id) return null;
      return { conversationId: order.invoice_conversation_id, message: null };
    }
    const buyerId = order.buyer_id;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(40216, ${buyerId}::int)`);
    let conv = rowOne<{id:number}>(await tx.execute(sql`
      SELECT id FROM conversations WHERE buyer_id = ${buyerId} AND seller_id = ${sellerId}
        AND conversation_type = 'services_digital' ${chatId ? sql`AND id = ${chatId}` : sql``}
      ORDER BY id DESC LIMIT 1
    `));
    if (!conv && chatId) return null;
    if (!conv) {
      conv = rowOne<{id:number}>(await tx.execute(sql`
        INSERT INTO conversations (buyer_id,seller_id,conversation_type)
        VALUES (${buyerId},${sellerId},'services_digital') RETURNING id
      `));
    }
    if (!conv) throw new Error("Missing conversation");
    const conversationId = conv.id;
    const expires = new Date(Date.now() + 72 * 3600000);
    const [buyer] = await tx.select({ preferredLanguage: usersTable.preferredLanguage })
      .from(usersTable).where(eq(usersTable.id, buyerId)).limit(1);
    const content = digitalInvoiceText(
      id, order.amount_cents, order.currency, expires, buyer?.preferredLanguage,
    );
    const [message] = await tx.insert(messagesTable).values({
      senderId: sellerId, conversationId, content, messageType: "text",
    }).returning();
    await tx.update(conversationsTable).set({lastMessage: content, lastMessageAt: message.createdAt})
      .where(eq(conversationsTable.id, conversationId));
    await tx.execute(sql`
      UPDATE digital_service_orders SET invoice_conversation_id = ${conversationId},
        invoice_sent_at = NOW(), invoice_expires_at = ${expires} WHERE id = ${id}
    `);
    return { conversationId, message };
  });
  if (!sent) {
    res.status(404).json({ error: "Order unavailable for invoicing" });
    return;
  }
  if (sent.message) {
    emitNewMessage(sent.conversationId, sent.message);
    emitConvUpdate(sent.conversationId, { lastMessage: sent.message.content, lastMessageAt: sent.message.createdAt.toISOString() });
  }
  res.json({ conversationId: sent.conversationId, invoice: `FS-${id}` });
});

router.get("/services/digital/orders", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const role = req.query.role === "seller" ? "seller" : "buyer";
  const chat = req.query.conversationId == null ? null : Number(req.query.conversationId);
  if (chat != null && (role !== "seller" || !Number.isSafeInteger(chat) || chat <= 0)) {
    res.status(400).json({error: "Invalid conversation"});
    return;
  }
  const rows = rowsOf(await db.execute(sql`
    SELECT o.*, l.title AS listing_title,
      (SELECT status FROM digital_service_settlements WHERE order_id = o.id) AS payout_status
    FROM digital_service_orders o
    LEFT JOIN digital_service_listings l ON l.id = o.listing_id
    WHERE ${role === "seller" ? sql`o.seller_id = ${userId}` : sql`o.buyer_id = ${userId}`}
    ${chat ? sql`AND l.status = 'published' AND o.amount_cents > 0
      AND o.status IN ('in_progress','revision_requested','delivered','completed')
      AND o.invoice_sent_at IS NULL
      AND EXISTS (SELECT 1 FROM conversations c WHERE c.id = ${chat}
        AND c.buyer_id = o.buyer_id AND c.seller_id = o.seller_id AND c.conversation_type = 'services_digital')` : sql``}
    ORDER BY o.created_at DESC
    LIMIT 50
  `));
  res.json({ orders: rows.map(({ request_key: _key, ...row }) => row) });
});

router.get("/services/digital/orders/:id", requireAuth, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.userId!;
  const order = rowOne(await db.execute(sql`
    SELECT o.*, l.title AS listing_title, l.status AS listing_status,
      (SELECT status FROM digital_service_settlements WHERE order_id = o.id) AS payout_status
    FROM digital_service_orders o LEFT JOIN digital_service_listings l ON l.id = o.listing_id
    WHERE o.id = ${id} AND (o.buyer_id = ${userId} OR o.seller_id = ${userId})
    LIMIT 1
  `));
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  const { request_key: _key, ...publicOrder } = order;
  res.json({ order: publicOrder });
});

router.patch("/services/digital/orders/:id", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const userId = req.userId!;
  const nextStatus = clampText(req.body?.status, 40);
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid order" });
    return;
  }
  const result = await db.transaction(async tx => {
    // Serialize buyer acceptance, seller delivery and dispute creation.
    const order = rowOne<Record<string, unknown>>(await tx.execute(sql`
      SELECT * FROM digital_service_orders WHERE id = ${id} FOR UPDATE
    `));
    if (!order || (Number(order.buyer_id) !== userId && Number(order.seller_id) !== userId)) {
      return { code: 404, error: "Order not found" };
    }
    const checks = rowOne<{ payment_request: boolean; open_dispute: boolean }>(await tx.execute(sql`
      SELECT EXISTS(SELECT 1 FROM digital_chat_payment_requests WHERE order_id = ${id}) AS payment_request,
        EXISTS(SELECT 1 FROM digital_service_disputes WHERE order_id = ${id} AND status <> 'resolved') AS open_dispute
    `));
    const decision = digitalOrderTransition({
      role: Number(order.buyer_id) === userId ? "buyer" : "seller",
      current: String(order.status), next: nextStatus, payment: String(order.payment_status),
      hasPaymentRequest: !!checks?.payment_request, openDispute: !!checks?.open_dispute,
    });
    if (decision === "deny") return { code: 409, error: "Invalid order transition. Paid or disputed orders require support." };
    if (decision === "allow") {
      await tx.execute(sql`
        UPDATE digital_service_orders SET status = ${nextStatus}, updated_at = NOW(),
          buyer_accepted_at = CASE WHEN ${nextStatus} = 'completed' THEN NOW() ELSE buyer_accepted_at END
        WHERE id = ${id}
      `);
      if (nextStatus === "completed") {
        const seller = rowOne<{country: string | null}>(await tx.execute(sql`
          SELECT country FROM users WHERE id = ${Number(order.seller_id)} FOR SHARE
        `));
        // The durable hold is not a transfer. Only a verified payment may be released.
        await tx.execute(sql`
          INSERT INTO digital_service_settlements (order_id, seller_id, route, country, amount_cents, currency)
          VALUES (${id}, ${Number(order.seller_id)}, ${digitalPayoutRoute(seller?.country)}, ${seller?.country ?? null},
            ${order.seller_net_cents == null ? null : Number(order.seller_net_cents)}, ${String(order.currency).toUpperCase()})
          ON CONFLICT (order_id) DO NOTHING
        `);
      }
    }
    return { code: 200 };
  });
  if (result.code !== 200) {
    res.status(result.code).json({ error: result.error });
    return;
  }
  res.json({ ok: true, status: nextStatus });
});

router.post("/services/digital/orders/:id/reviews", requireAuth, async (req, res): Promise<void> => {
  const orderId = Number(req.params.id);
  const userId = req.userId!;
  const rating = Number(req.body?.rating);
  const comment = clampText(req.body?.comment, 2000);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    res.status(400).json({ error: "rating 1-5 required" });
    return;
  }
  const order = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT * FROM digital_service_orders WHERE id = ${orderId} AND buyer_id = ${userId} LIMIT 1
  `));
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  if (!["delivered", "completed"].includes(String(order.status))) {
    res.status(400).json({ error: "Order not eligible for review" });
    return;
  }
  try {
    await db.execute(sql`
      INSERT INTO digital_service_reviews (order_id, listing_id, reviewer_id, rating, comment)
      VALUES (${orderId}, ${order.listing_id}, ${userId}, ${rating}, ${comment})
    `);
    res.status(201).json({ ok: true });
  } catch {
    res.status(409).json({ error: "Review already exists" });
  }
});

router.get("/services/digital/listings/:id/reviews", optionalAuth, async (req, res): Promise<void> => {
  const listingId = Number(req.params.id);
  const reviews = rowsOf(await db.execute(sql`
    SELECT r.*, u.name AS reviewer_name
    FROM digital_service_reviews r
    LEFT JOIN users u ON u.id = r.reviewer_id
    WHERE r.listing_id = ${listingId}
    ORDER BY r.created_at DESC
    LIMIT 50
  `));
  res.json({ reviews });
});

router.post("/services/digital/orders/:id/disputes", requireAuth, async (req, res): Promise<void> => {
  const orderId = Number(req.params.id);
  const userId = req.userId!;
  const reason = clampText(req.body?.reason, 2000);
  if (reason.length < 10) {
    res.status(400).json({ error: "reason required" });
    return;
  }
  const row = await db.transaction(async tx => {
    const order = rowOne<Record<string, unknown>>(await tx.execute(sql`
      SELECT * FROM digital_service_orders WHERE id = ${orderId}
        AND (buyer_id = ${userId} OR seller_id = ${userId}) FOR UPDATE
    `));
    if (!order) return null;
    return rowOne<{ id: number }>(await tx.execute(sql`
      INSERT INTO digital_service_disputes (order_id, opened_by, reason)
      VALUES (${orderId}, ${userId}, ${reason}) RETURNING id
    `));
  });
  if (!row) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  res.status(201).json({ id: row.id, status: "open" });
});

router.post("/services/digital/orders/:id/files", requireAuth, async (req, res): Promise<void> => {
  const orderId = Number(req.params.id);
  const userId = req.userId!;
  const objectPath = clampText(req.body?.objectPath, 500);
  const fileName = clampText(req.body?.fileName, 255);
  const mimeType = clampText(req.body?.mimeType, 120) || null;
  const byteSize = Math.max(0, Number(req.body?.byteSize) || 0) || null;
  const kind = clampText(req.body?.kind ?? "delivery", 32) || "delivery";

  if (!objectPath || !fileName) {
    res.status(400).json({ error: "objectPath and fileName required" });
    return;
  }
  // Allow Wasabi object keys OR absolute https CDN/Wasabi URLs (delivery downloads).
  if (objectPath.includes("..")) {
    res.status(400).json({ error: "Invalid objectPath" });
    return;
  }
  const isHttps = /^https:\/\//i.test(objectPath);
  if (!isHttps && /^[a-z]+:/i.test(objectPath)) {
    res.status(400).json({ error: "Invalid objectPath" });
    return;
  }

  const order = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT * FROM digital_service_orders WHERE id = ${orderId} LIMIT 1
  `));
  if (!order || (Number(order.buyer_id) !== userId && Number(order.seller_id) !== userId)) {
    res.status(404).json({ error: "Order not found" });
    return;
  }

  const row = rowOne<Record<string, unknown>>(await db.execute(sql`
    INSERT INTO digital_service_files
      (order_id, uploaded_by, object_path, file_name, mime_type, byte_size, kind)
    VALUES
      (${orderId}, ${userId}, ${objectPath}, ${fileName}, ${mimeType}, ${byteSize}, ${kind})
    RETURNING *
  `));
  res.status(201).json({ file: row ? publicFileMeta(row) : null });
});

router.get("/services/digital/orders/:id/files", requireAuth, async (req, res): Promise<void> => {
  const orderId = Number(req.params.id);
  const userId = req.userId!;
  const order = rowOne(await db.execute(sql`
    SELECT id FROM digital_service_orders WHERE id = ${orderId}
      AND (buyer_id = ${userId} OR seller_id = ${userId}) LIMIT 1
  `));
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  const files = rowsOf(await db.execute(sql`
  SELECT * FROM digital_service_files WHERE order_id = ${orderId} ORDER BY created_at ASC
  `));
  const { getWasabiPresignedUrl, isWasabiConfigured } = await import("../lib/s3");
  const out = [];
  for (const f of files) {
    const meta = publicFileMeta(f as Record<string, unknown>);
    if (!meta.downloadUrl && isWasabiConfigured()) {
      try {
        const key = String((f as Record<string, unknown>).object_path || "");
        if (key && !key.includes("..")) {
          meta.downloadUrl = await getWasabiPresignedUrl(key, 3600);
        }
      } catch {
        /* leave downloadUrl null */
      }
    }
    out.push(meta);
  }
  res.json({ files: out });
});

router.post("/services/digital/ai/listing-assist", requireAuth, async (req, res): Promise<void> => {
  if (!isCapabilityEnabled("services_assist")) {
    res.status(503).json({ error: "AI assist disabled", code: "AI_CAPABILITY_DISABLED" });
    return;
  }
  const userId = req.userId!;
  const lang = clampText(req.body?.language ?? "en", 8).toLowerCase();
  const language = AI_LANGS.has(lang) ? lang : "en";
  const notes = clampText(req.body?.notes ?? req.body?.brief, 2000);
  const category = clampText(req.body?.category, 120);
  if (!notes && !category) {
    res.status(400).json({ error: "notes or category required" });
    return;
  }

  try {
    const quota = await assertWithinDailyQuota({ userId, capability: "services_assist" });
    const langLabel =
      language === "fr" ? "French" : language === "ht" ? "Haitian Creole" : language === "es" ? "Spanish" : "English";
    const messages: ChatTurn[] = [{
      role: "user",
      content: `Language: ${langLabel}\nCategory: ${category || "general digital services"}\nSeller notes:\n${notes}`,
    }];
    const result = await completeChat({
      system: LISTING_ASSIST_SYSTEM,
      messages,
      maxTokens: 1200,
      temperature: 0.3,
    });
    await recordAiUsage({
      userId,
      capability: "services_assist",
      model: result.model,
      provider: result.provider,
      inputChars: messages[0].content.length,
      outputChars: result.text.length,
      feature: "digital_listing_assist",
      success: true,
    });

    let suggestion: unknown = null;
    try {
      const start = result.text.indexOf("{");
      const end = result.text.lastIndexOf("}");
      suggestion = JSON.parse(start >= 0 && end > start ? result.text.slice(start, end + 1) : result.text);
    } catch {
      suggestion = { raw: result.text };
    }

    res.json({
      language,
      suggestion,
      model: result.model,
      provider: result.provider,
      quota: { ...quota, remaining: Math.max(0, quota.remaining - 1) },
    });
  } catch (err: unknown) {
    const e = err as { message?: string; code?: string; status?: number };
    const status = e?.status ?? (e?.code === "AI_QUOTA_EXCEEDED" ? 429 : 503);
    res.status(status).json({ error: e?.message ?? "AI unavailable", code: e?.code ?? "AI_ERROR" });
  }
});

/**
 * Start (or resume) a digital-services chat with a freelancer.
 * Does NOT use market listingId — keyed by seller + conversationType.
 */
router.post(
  "/services/digital/conversations",
  requireAuth,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const body = req.body ?? {};
    const sellerId = Number(body.sellerId);
    const listingIdRaw = body.listingId != null ? Number(body.listingId) : null;
    if (!Number.isFinite(sellerId) || sellerId <= 0) {
      res.status(400).json({ error: "sellerId is required" });
      return;
    }
    if (Number(req.userId) === sellerId) {
      res.status(400).json({ error: "Cannot message yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
      return;
    }

    const allowed = rowOne(await db.execute(sql`SELECT id FROM users
      WHERE id = ${sellerId} AND NOT is_banned AND ${visibleProvider(req.userId, sql`users.id`)}`));
    if (!allowed) { res.status(403).json({ error: "Provider unavailable" }); return; }

    let listing: Record<string, unknown> | null = null;
    if (listingIdRaw != null && Number.isFinite(listingIdRaw) && listingIdRaw > 0) {
      listing = rowOne(await db.execute(sql`
        SELECT id, seller_id, title, cover_image, status
        FROM digital_service_listings
        WHERE id = ${listingIdRaw}
        LIMIT 1
      `));
      if (!listing) {
        res.status(404).json({ error: "Digital listing not found" });
        return;
      }
      if (Number(listing.seller_id) !== sellerId) {
        res.status(400).json({ error: "Seller does not own this listing" });
        return;
      }
      const status = String(listing.status || "");
      if (status !== "published" && Number(listing.seller_id) !== Number(req.userId)) {
        res.status(404).json({ error: "Digital listing not found" });
        return;
      }
    }

    const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, sellerId)).limit(1);
    if (!seller) {
      res.status(404).json({ error: "Seller not found" });
      return;
    }

    const [existing] = await db
      .select()
      .from(conversationsTable)
      .where(
        and(
          eq(conversationsTable.buyerId, req.userId!),
          eq(conversationsTable.sellerId, sellerId),
          eq(conversationsTable.conversationType, "services_digital"),
        ),
      )
      .limit(1);

    let conversationId = existing?.id ?? 0;
    if (!conversationId) {
      const [conv] = await db
        .insert(conversationsTable)
        .values({
          listingId: null,
          restaurantId: null,
          beautyBusinessId: null,
          servicesBusinessId: null,
          buyerId: req.userId!,
          sellerId,
          conversationType: "services_digital",
        } as any)
        .returning();
      conversationId = conv.id;
    }

    const listingId =
      listing?.id != null && Number.isFinite(Number(listing.id)) ? Number(listing.id) : null;
    let startingPrice: number | null = null;
    let currency: string | null = null;
    if (listingId) {
      const pkg = rowOne<{ price_cents?: number; currency?: string }>(await db.execute(sql`
        SELECT price_cents, currency
        FROM digital_service_packages
        WHERE listing_id = ${listingId}
        ORDER BY price_cents ASC
        LIMIT 1
      `));
      if (pkg?.price_cents != null) startingPrice = Number(pkg.price_cents) / 100;
      currency = pkg?.currency ? String(pkg.currency) : null;
    }

    const title = listing
      ? String(listing.title || "Digital service")
      : publicDisplayName(seller.name, "Flexa Services pro");
    const image = listing?.cover_image ? String(listing.cover_image) : seller.avatar || null;
    const card = buildDigitalServicesCardPayload({
      sellerId,
      listingId,
      title,
      image,
      sellerName: publicDisplayName(seller.name, ""),
      price: startingPrice,
      currency,
    });
    const cardContent = serializeDigitalServicesCard(card);
    const preview = digitalServicesCardPreview(card);
    const clientMessageId = digitalServicesCardClientMessageId(sellerId, listingId);

    const [existingCard] = await db
      .select({ id: messagesTable.id })
      .from(messagesTable)
      .where(
        and(
          eq(messagesTable.conversationId, conversationId),
          eq(messagesTable.isDeleted, false),
          sql`(
            ${messagesTable.clientMessageId} = ${clientMessageId}
            OR (
              ${messagesTable.messageType} = ${DIGITAL_SERVICES_CARD_MESSAGE_TYPE}
              AND ${messagesTable.content} ILIKE ${`%"sellerId":${sellerId}%`}
            )
          )`,
        ),
      )
      .limit(1);

    let cardInserted = false;
    if (!existingCard) {
      await db.insert(messagesTable).values({
        conversationId,
        senderId: req.userId!,
        content: cardContent,
        messageType: DIGITAL_SERVICES_CARD_MESSAGE_TYPE,
        imageUrl: card.image,
        clientMessageId,
        isRead: false,
      } as any);
      await db
        .update(conversationsTable)
        .set({ lastMessage: preview, lastMessageAt: new Date() })
        .where(eq(conversationsTable.id, conversationId));
      cardInserted = true;
    }

    res.status(existing ? 200 : 201).json({
      id: conversationId,
      listingId: null,
      digitalListingId: listingId,
      sellerId,
      conversationType: "services_digital",
      otherUserId: sellerId,
      otherUserName: publicDisplayName(seller.name, ""),
      otherUserAvatar: seller.avatar ?? null,
      lastMessage: cardInserted ? preview : (existing?.lastMessage ?? preview),
      lastMessageAt: cardInserted
        ? new Date().toISOString()
        : (existing?.lastMessageAt?.toISOString() ?? null),
      unreadCount: 0,
      cardInserted,
    });
  },
);

export default router;