import { activeAudienceLimit, IMAGE_DRAFT_METHOD, productBoostPhoto } from "../lib/nativeProductBoost";
import { enqueueMediaReview } from "../lib/mediaReviewService";
import { webBoostCheckout, CampaignConflict, lockBoostListing, boostActivationLifecycle } from "../lib/boostCheckout";
/**
 * Booster Pro — saved audiences, analytics, drafts, image/video launch, events.
 */
import { Router } from "express";
import {
  db,
  listingsTable,
  boostsTable,
  boostSavedAudiencesTable,
  categoriesTable,
  usersTable,
} from "@workspace/db";
import { eq, and, desc, isNull, sql } from "drizzle-orm";
import { requireAuth, optionalAuth, requireNotRestricted, requireCardNotBlocked } from "../middlewares/auth";
import {
  validateAudience,
  validateBudget,
  countEligibleAudienceUsers,
  dailyBudgetFromTotal,
  PLAN_META,
  NATIVE_VIDEO_BOOST_PLANS,
  validateNativeVideoBoostPricing,
  type Plan,
} from "../lib/boostTargeting";
import { HAITI_COMMUNES_BY_DEPARTMENT, HAITI_DEPARTMENT_NAMES } from "../lib/haitiGeography";
import { deductWalletHybrid } from "./wallet";
import { canonicalizeReusedListingBoostVideo, verifyAndCanonicalizeBoostVideoUrl } from "../lib/boostVideoAsset";
import { wasabiVideoPosterPath } from "../lib/videoPoster";
import { listingAudienceFieldsForActivation } from "../lib/boostDelivery";
import { resolveBoostCampaignEnd, resolveBoostCampaignStart } from "../lib/boostCampaignWindow";
import { logger } from "../lib/logger";

const router = Router();

const MAX_VIDEO_SECONDS = 120; // Booster Pro: 2 minutes
const BUDGET_PRESETS = [2, 5, 10, 20];

function planFromDays(days: number): Plan {
  if (days <= 1) return "1day";
  if (days <= 3) return "3day";
  return "7day";
}

function daysBetween(startIso: string, endIso: string): number {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.max(1, Math.ceil((end - start) / 86_400_000));
}

/** Geography + presets for the create wizard. */
router.get("/booster/meta", requireAuth, async (req, res): Promise<void> => {
  res.json({
    maxVideoSeconds: MAX_VIDEO_SECONDS,
    budgetPresets: BUDGET_PRESETS,
    haitiDepartments: HAITI_DEPARTMENT_NAMES,
    communesByDepartment: HAITI_COMMUNES_BY_DEPARTMENT,
    radiusKm: [1, 5, 10, 20, 25, 50],
  });
});

/** Saved audiences CRUD */
router.get("/booster/audiences", requireAuth, async (req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(boostSavedAudiencesTable)
    .where(eq(boostSavedAudiencesTable.userId, req.userId!))
    .orderBy(desc(boostSavedAudiencesTable.updatedAt));
  res.json({
    audiences: rows.map((r) => ({
      id: r.id,
      name: r.name,
      audienceType: r.audienceType,
      country: r.country,
      state: r.state,
      cities: r.cities ?? [],
      neighborhood: r.neighborhood,
      radiusKm: r.radiusKm,
      ageMin: r.ageMin,
      ageMax: r.ageMax,
      gender: r.gender,
      objective: r.objective,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    })),
  });
});

router.post("/booster/audiences", requireAuth, async (req, res): Promise<void> => {
  const name = String(req.body?.name ?? "").trim().slice(0, 100);
  if (!name) { res.status(400).json({ error: "Name required" }); return; }
  const country = String(req.body?.country ?? req.user?.country ?? "").trim();
  if (!country) { res.status(400).json({ error: "Country required" }); return; }

  const audienceCheck = validateAudience(
    {
      country,
      state: req.body?.state ?? null,
      cities: req.body?.cities ?? null,
      city: req.body?.city ?? null,
      neighborhood: req.body?.neighborhood ?? null,
      radiusKm: req.body?.radiusKm ?? null,
      audienceType: req.body?.audienceType ?? "custom",
      ageMin: req.body?.ageMin,
      ageMax: req.body?.ageMax,
      gender: req.body?.gender,
      objective: req.body?.objective,
      audienceName: name,
    },
    req.user?.country,
  );
  if (!audienceCheck.ok) { res.status(400).json({ error: audienceCheck.error }); return; }
  const a = audienceCheck.audience;

  const [row] = await db
    .insert(boostSavedAudiencesTable)
    .values({
      userId: req.userId!,
      name,
      audienceType: a.audienceType ?? "custom",
      country: a.country,
      state: a.state ?? null,
      cities: a.cities ?? null,
      neighborhood: a.neighborhood ?? null,
      radiusKm: a.radiusKm ?? null,
      ageMin: a.ageMin ?? 18,
      ageMax: a.ageMax ?? 65,
      gender: a.gender ?? "all",
      objective: a.objective ?? "auto",
    })
    .returning();

  res.status(201).json({ audience: row });
});

router.delete("/booster/audiences/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (!id) { res.status(400).json({ error: "Invalid id" }); return; }
  await db
    .delete(boostSavedAudiencesTable)
    .where(and(eq(boostSavedAudiencesTable.id, id), eq(boostSavedAudiencesTable.userId, req.userId!)));
  res.json({ ok: true });
});

/** Campaign list: active / completed / draft */
router.get("/booster/campaigns", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const now = new Date();
  const rows = await db
    .select({
      boostId: boostsTable.id,
      listingId: listingsTable.id,
      title: sql<string>`COALESCE(${boostsTable.adTitle}, ${listingsTable.title})`,
      description: boostsTable.adDescription,
      price: listingsTable.price,
      images: listingsTable.images,
      boostVideoUrl: sql<string | null>`CASE WHEN ${boostsTable.paymentStatus} = 'draft' THEN ${boostsTable.videoUrl} ELSE COALESCE(${boostsTable.videoUrl}, ${listingsTable.boostVideoUrl}) END`,
      boostImageUrl: listingsTable.boostImageUrl,
      audienceType: boostsTable.audienceType,
      audienceCountry: boostsTable.audienceCountry,
      audienceState: boostsTable.audienceState,
      audienceCity: boostsTable.audienceCity,
      audienceCities: boostsTable.audienceCities,
      audienceRadiusKm: boostsTable.audienceRadiusKm,
      durationDays: boostsTable.durationDays,
      adFormat: sql<string>`COALESCE(${boostsTable.adFormat}, ${listingsTable.boostAdFormat}, 'video')`,
      paymentStatus: boostsTable.paymentStatus,
      campaignStatus: boostsTable.campaignStatus,
      impressions: boostsTable.impressions,
      clicks: boostsTable.clicks,
      skips: boostsTable.skips,
      videoViews: boostsTable.videoViews,
      budget: boostsTable.budget,
      plan: boostsTable.plan,
      startsAt: boostsTable.startsAt,
      expiresAt: boostsTable.expiresAt,
      boostStartAt: listingsTable.boostStartAt,
      boostExpiresAt: listingsTable.boostExpiresAt,
      createdAt: boostsTable.createdAt,
    })
    .from(boostsTable)
    .innerJoin(listingsTable, eq(listingsTable.id, boostsTable.listingId))
    .where(eq(boostsTable.userId, userId))
    .orderBy(desc(boostsTable.createdAt))
    .limit(100);

  const campaigns = rows.map((r) => {
    const expired = r.expiresAt <= now || (!!r.boostExpiresAt && r.boostExpiresAt <= now);
    let status = r.campaignStatus || "pending";
    if (r.paymentStatus === "draft" || status === "draft") status = "draft";
    else if (status === "paused" && r.paymentStatus === "paid" && !expired) status = "paused";
    else if (r.paymentStatus === "paid" && !expired) status = "active";
    else if (r.paymentStatus === "paid" && expired) status = "expired";
    return {
      boostId: r.boostId,
      listingId: r.listingId,
      title: r.title,
      description: r.description,
      thumbnail:
        r.boostImageUrl
        || r.images?.[0]
        || wasabiVideoPosterPath(r.boostVideoUrl)
        || null,
      posterUrl: wasabiVideoPosterPath(r.boostVideoUrl),
      boostVideoUrl: r.boostVideoUrl,
      audienceType: r.audienceType ?? "advantage_plus",
      audienceCountry: r.audienceCountry ?? null,
      audienceState: r.audienceState ?? null,
      audienceCity: r.audienceCity ?? null,
      audienceCities: r.audienceCities ?? null,
      audienceRadiusKm: r.audienceRadiusKm ?? null,
      durationDays: r.durationDays ?? null,
      boostImageUrl: r.boostImageUrl,
      adFormat: r.adFormat,
      status,
      paymentStatus: r.paymentStatus,
      impressions: r.impressions ?? 0,
      clicks: r.clicks ?? 0,
      skips: r.skips ?? 0,
      videoViews: r.videoViews ?? 0,
      reach: Math.round((r.impressions ?? 0) * 0.62),
      budget: Number(r.budget ?? 0),
      plan: r.plan,
      startsAt: (r.startsAt ?? r.boostStartAt)?.toISOString() ?? null,
      endsAt: (r.boostExpiresAt ?? r.expiresAt)?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  });

  res.json({ campaigns });
});

/** Analytics aggregate + real daily series (no fabricated charts). */
router.get("/booster/analytics", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const boostId = req.query.boostId ? parseInt(String(req.query.boostId), 10) : null;

  const conds = [eq(boostsTable.userId, userId), eq(boostsTable.paymentStatus, "paid")];
  if (boostId && Number.isFinite(boostId)) conds.push(eq(boostsTable.id, boostId));

  const boostRows = await db
    .select({
      id: boostsTable.id,
      impressions: boostsTable.impressions,
      clicks: boostsTable.clicks,
      skips: boostsTable.skips,
      videoViews: boostsTable.videoViews,
      budget: boostsTable.budget,
      price: boostsTable.price,
    })
    .from(boostsTable)
    .where(and(...conds));

  const impressions = boostRows.reduce((s, r) => s + (r.impressions ?? 0), 0);
  const clicks = boostRows.reduce((s, r) => s + (r.clicks ?? 0), 0);
  const skips = boostRows.reduce((s, r) => s + (r.skips ?? 0), 0);
  const videoViews = boostRows.reduce((s, r) => s + (r.videoViews ?? 0), 0);
  const { estimatedSpendUsd } = await import("../lib/boostAnalytics");
  const spend = Math.round(
    boostRows.reduce((s, r) => s + estimatedSpendUsd(r.impressions ?? 0, Number(r.budget ?? r.price ?? 0)), 0) * 100,
  ) / 100;

  const ids = boostRows.map((r) => r.id);
  let series: Array<{ date: string; impressions: number; clicks: number; videoViews: number }> = [];
  if (ids.length > 0) {
    const { boostDailyImpressionsTable } = await import("@workspace/db");
    const { inArray } = await import("drizzle-orm");
    const daily = await db
      .select({
        date: boostDailyImpressionsTable.date,
        impressions: sql<number>`COALESCE(SUM(${boostDailyImpressionsTable.impressionCount}), 0)::int`,
      })
      .from(boostDailyImpressionsTable)
      .where(inArray(boostDailyImpressionsTable.boostId, ids))
      .groupBy(boostDailyImpressionsTable.date)
      .orderBy(boostDailyImpressionsTable.date);
    series = daily.map((d) => ({
      date: d.date,
      impressions: Number(d.impressions),
      clicks: 0,
      videoViews: 0,
    }));
  }

  res.json({
    totals: {
      impressions,
      reach: null,
      reachAvailable: false,
      videoViews,
      clicks,
      skips,
      spend,
      campaigns: boostRows.length,
    },
    series,
    note: "Series uses recorded daily impressions only. Reach is not estimated.",
  });
});

/**
 * Save or launch a Booster Pro campaign (image or video).
 * body.mode = "draft" | "launch"
 * Payment on launch uses wallet (same as video-only); card flows can follow existing initiate.
 */
router.post("/booster/campaigns", requireAuth, requireNotRestricted, requireCardNotBlocked, async (req, res): Promise<void> => {
  if (req.body?.mode !== "draft" && !webBoostCheckout(req)) {
    res.status(403).json({ code: "BOOST_UNAVAILABLE", error: "Paid boosts are unavailable in this app." });
    return;
  }
  const userId = req.userId!;
  const mode = req.body?.mode === "draft" ? "draft" : "launch";
  const adFormat = req.body?.adFormat === "image" ? "image" : "video";
  const adTitle = String(req.body?.adTitle ?? "").trim().slice(0, 120);
  const adDescription = String(req.body?.adDescription ?? "").trim().slice(0, 2000);
  const videoUrlRaw = typeof req.body?.videoUrl === "string" ? req.body.videoUrl.trim() : "";
  const reuseListingVideo = req.body?.reuseListingVideo === true;
  const imageUrlRaw = typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim() : "";
  const listingIdIn = req.body?.listingId ? parseInt(String(req.body.listingId), 10) : null;
  const startDate = String(req.body?.startDate ?? "").trim();
  const endDate = String(req.body?.endDate ?? "").trim();
  const rawCta = String(req.body?.ctaType ?? "none").trim().toLowerCase();
  const ctaType = (["buy_now", "message", "whatsapp", "none", "link"] as const).includes(rawCta as any)
    ? rawCta
    : "none";
  const whatsappNumber = String(req.body?.whatsappNumber ?? "").replace(/\D/g, "").slice(0, 20) || null;
  const externalLink = String(req.body?.externalLink ?? "").trim().slice(0, 500) || null;
  const ctaText = String(req.body?.ctaText ?? "").trim().slice(0, 80) || null;

  if (ctaType === "whatsapp" && mode === "launch" && !whatsappNumber) {
    res.status(400).json({ error: "WhatsApp number required for WhatsApp CTA" }); return;
  }
  if (ctaType === "buy_now" && mode === "launch" && !listingIdIn) {
    res.status(400).json({ error: "Buy Now requires an attached product" }); return;
  }

  if (!adTitle) { res.status(400).json({ error: "Ad title required" }); return; }
  if (adFormat === "video" && !videoUrlRaw && mode === "launch") {
    res.status(400).json({ error: "Video required for video ads" }); return;
  }
  if (adFormat === "image" && !imageUrlRaw && mode === "launch") {
    res.status(400).json({ error: "Image required for image ads" }); return;
  }

  if (reuseListingVideo && (adFormat !== "video" || !videoUrlRaw || !Number.isSafeInteger(listingIdIn) || !listingIdIn || listingIdIn <= 0)) {
    res.status(400).json({ error: "Select a product with an existing video." }); return;
  }
  let videoUrl: string | null = null;
  if (videoUrlRaw && !reuseListingVideo) {
    videoUrl = verifyAndCanonicalizeBoostVideoUrl(videoUrlRaw, userId);
    if (!videoUrl) {
      res.status(400).json({ error: "Video must be a completed normalized Boost upload." });
      return;
    }
  }
  const reuseListingPhoto = req.body?.reuseListingPhoto === true;
  if (reuseListingPhoto && (adFormat !== "image" || videoUrlRaw || !listingIdIn || !Number.isSafeInteger(listingIdIn) || listingIdIn <= 0)) {
    res.status(400).json({ error: "Select a product with a photo." }); return;
  }
  let imageUrl = imageUrlRaw || null;

  const pricingChannel = String(req.body?.pricingChannel ?? "").trim().toLowerCase();
  const isNativeVideoPricing = pricingChannel === "native_video";

  let days = startDate && endDate ? daysBetween(startDate, endDate) : 7;
  let plan: Plan = planFromDays(days);
  let budget: number;

  // Legacy clients open the store immediately after saving a native draft.
  // Stop before payment if the client cannot return a store transaction ID.
  if (isNativeVideoPricing && mode === "draft" && req.body?.receiptVersion !== 1) {
    res.status(409).json({ code: "VIDEO_BOOST_UPDATE_REQUIRED", error: "Update Flexa Market to use Video Boost." });
    return;
  }
  if (isNativeVideoPricing) {
    const nativeCheck = validateNativeVideoBoostPricing({
      planId: req.body?.planId ?? req.body?.plan,
      budget: req.body?.budget,
      durationDays: days,
    });
    if (!nativeCheck.ok) {
      res.status(400).json({ error: nativeCheck.error, code: "NATIVE_VIDEO_BOOST_PRICING" });
      return;
    }
    days = nativeCheck.days;
    plan = nativeCheck.planId;
    budget = nativeCheck.amountUsd;
  } else {
    if (days < 1 || days > 30) {
      res.status(400).json({ error: "Duration must be between 1 and 30 days" }); return;
    }
    plan = planFromDays(days);
    const budgetCheck = validateBudget(req.body?.budget ?? PLAN_META[plan].basePrice, plan);
    if (!budgetCheck.ok) { res.status(400).json({ error: budgetCheck.error }); return; }
    budget = budgetCheck.budget;
  }

  const audienceCheck = validateAudience(
    { ...req.body?.audience, country: req.body?.audience?.country ?? req.user?.country },
    req.user?.country,
  );
  if (!audienceCheck.ok) { res.status(400).json({ error: audienceCheck.error }); return; }
  const audience = audienceCheck.audience;

  const startsAt = resolveBoostCampaignStart(startDate);
  // Keep the campaign live until the selected end date and the matching end time.
  const expiresAt = isNativeVideoPricing
    ? new Date(startsAt.getTime() + days * 86_400_000)
    : resolveBoostCampaignEnd(endDate, startsAt, days);
  if (!(expiresAt > startsAt)) {
    res.status(400).json({ error: "End date must be after start date" }); return;
  }

  // Resolve or create listing (ghost for video/image-only)
  let listingId = listingIdIn && Number.isFinite(listingIdIn) ? listingIdIn : null;
  const nativePhoto = isNativeVideoPricing && mode === "draft" && adFormat === "image";
  if (nativePhoto && (!listingId || listingId !== req.body.listingId || videoUrl || imageUrl)) {
    res.status(400).json({ error: "Select an existing product without custom media." }); return;
  }
  if (listingId) {
    const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
    if (!listing || listing.sellerId !== userId) {
      res.status(403).json({ error: "Listing not found" }); return;
    }
    if (reuseListingPhoto) {
      imageUrl = productBoostPhoto(listing, userId, audience.country);
      if (!imageUrl) { res.status(409).json({ error: "An available product with an approved photo is required." }); return; }
    }
    if (reuseListingVideo) {
      if (listing.country !== audience.country || listing.status !== "available" ||
          listing.moderationStatus !== "approved" || listing.lifecycleStatus !== "published") {
        res.status(409).json({ error: "Only approved, published products in your country can be boosted." }); return;
      }
      videoUrl = canonicalizeReusedListingBoostVideo(videoUrlRaw, listing.listingVideoUrl);
      if (!videoUrl) {
        res.status(409).json({ error: "The existing product video is unavailable or has changed." }); return;
      }
    }
    if (isNativeVideoPricing && mode === "draft" && listing.isBoosted &&
        listing.boostExpiresAt && listing.boostExpiresAt > new Date()) {
      res.status(409).json({ error: "A campaign is already running for this product." }); return;
    }
    if (nativePhoto && !productBoostPhoto(listing, userId, audience.country)) {
      res.status(409).json({ error: "An available product with an approved photo is required." }); return;
    }
  }
  // A cancelled store purchase leaves its draft behind; reuse it on retry.
  let reusedDraft: { id: number; listingId: number } | undefined;
  if (isNativeVideoPricing && mode === "draft" && (videoUrl || nativePhoto)) {
    [reusedDraft] = await db
      .select({ id: boostsTable.id, listingId: boostsTable.listingId })
      .from(boostsTable)
      .innerJoin(listingsTable, eq(listingsTable.id, boostsTable.listingId))
      .where(and(
        eq(boostsTable.userId, userId),
        eq(boostsTable.paymentStatus, "draft"),
        eq(boostsTable.campaignStatus, "draft"),
        isNull(boostsTable.paymentRef),
        eq(boostsTable.adFormat, adFormat),
        eq(listingsTable.sellerId, userId),
        eq(listingsTable.moderationStatus, "approved"),
        nativePhoto ? eq(boostsTable.paymentMethod, IMAGE_DRAFT_METHOD) : eq(boostsTable.videoUrl, videoUrl!),
        listingId
          ? eq(boostsTable.listingId, listingId)
          : and(eq(listingsTable.status, "hidden"), eq(listingsTable.lifecycleStatus, "draft")),
      ))
      .orderBy(desc(boostsTable.createdAt))
      .limit(1);
    if (reusedDraft && !listingId) {
      listingId = reusedDraft.listingId;
      await db.update(listingsTable).set({
        title: adTitle,
        description: adDescription || adTitle,
        location: audience.city || audience.state || audience.country,
        city: audience.city ?? null,
        state: audience.state ?? null,
        country: audience.country,
      }).where(eq(listingsTable.id, listingId));
    }
  }
  if (!listingId) {
    const [cat] = await db.select({ id: categoriesTable.id }).from(categoriesTable).limit(1);
    if (!cat) { res.status(500).json({ error: "No category available" }); return; }
    const [created] = await db
      .insert(listingsTable)
      .values({
        title: adTitle,
        description: adDescription || adTitle,
        price: 0,
        currency: "USD",
        categoryId: cat.id,
        condition: "good",
        location: audience.city || audience.state || audience.country,
        city: audience.city ?? null,
        state: audience.state ?? null,
        country: audience.country,
        images: imageUrl ? [imageUrl] : [],
        status: "hidden",
        moderationStatus: "approved",
        lifecycleStatus: mode === "draft" ? "draft" : "published",
        sellerId: userId,
        boostVideoUrl: videoUrl,
        boostImageUrl: imageUrl,
        boostAdFormat: adFormat,
        boostCtaType: ctaType,
        boostWhatsappNumber: whatsappNumber,
        boostExternalLink: externalLink,
        boostCtaText: ctaText,
      })
      .returning({ id: listingsTable.id });
    listingId = created.id;
  }

  let reach: number | null = isNativeVideoPricing ? null : 0;
  try {
    const { eligibleUsers } = await countEligibleAudienceUsers(db, usersTable, audience,
      isNativeVideoPricing ? { days, sellerId: userId } : undefined);
    reach = isNativeVideoPricing ? activeAudienceLimit(eligibleUsers, budget) : eligibleUsers;
  } catch (err) {
    logger.warn({ err }, "boosterPro audience count failed");
  }
  const dailyBudget = dailyBudgetFromTotal(budget, plan);

  if (mode === "draft") {
    const draftValues = {
        listingId: listingId!,
        userId,
        plan,
        price: budget,
        budget,
        estimatedReach: reach,
        audienceType: audience.audienceType ?? "advantage_plus",
        audienceName: audience.audienceName ?? null,
        audienceCountry: audience.country,
        audienceState: audience.state ?? null,
        audienceCity: audience.city ?? null,
        audienceCities: audience.cities ?? null,
        audienceNeighborhood: audience.neighborhood ?? null,
        audienceRadiusKm: audience.radiusKm ?? null,
        audienceAgeMin: audience.ageMin ?? 18,
        audienceAgeMax: audience.ageMax ?? 65,
        audienceGender: audience.gender ?? "all",
        objective: audience.objective ?? "auto",
        dailyBudget,
        durationDays: days,
        paymentMethod: nativePhoto ? IMAGE_DRAFT_METHOD : "wallet",
        paymentStatus: "draft",
        campaignStatus: "draft",
        adFormat,
        adTitle,
        adDescription: adDescription || null,
        videoUrl,
        startsAt,
        expiresAt,
    };
    let boost = reusedDraft
      ? (await db.update(boostsTable).set(draftValues).where(and(
          eq(boostsTable.id, reusedDraft.id),
          eq(boostsTable.paymentStatus, "draft"),
          eq(boostsTable.campaignStatus, "draft"),
          isNull(boostsTable.paymentRef),
        )).returning())[0]
      : undefined;
    if (!boost && reusedDraft) {
      res.status(409).json({ error: "Campaign changed. Refresh and retry." }); return;
    }
    boost ??= (await db.insert(boostsTable).values(draftValues).returning())[0];

    // Draft creatives belong to the campaign. Never replace a live listing.
    res.status(201).json({ boostId: boost.id, listingId, status: "draft", nativePhotoReady: nativePhoto });
    return;
  }

  if (videoUrl) {
    const review = await enqueueMediaReview({
      ownerId: userId, entityId: listingId, scope: "boost_video", assetUrl: videoUrl, mediaType: "video",
    });
    if (review.status === "rejected") {
      res.status(409).json({ error: "Video rejected" }); return;
    }
  }
  // Launch — wallet deduct
  const paymentRef = `booster-pro-${userId}-${Date.now()}`;
  try {
    let activatedId = 0;
    const result = await deductWalletHybrid(userId, budget, `Booster Pro: ${adTitle}`, "boost_debit", userId, async (tx) => {
      const locked = await lockBoostListing(tx, listingId!, userId);
      const [boost] = await tx
        .insert(boostsTable)
        .values({
          listingId: listingId!,
          userId,
          plan,
          price: budget,
          budget,
          estimatedReach: reach,
          audienceType: audience.audienceType ?? "advantage_plus",
          audienceName: audience.audienceName ?? null,
          audienceCountry: audience.country,
          audienceState: audience.state ?? null,
          audienceCity: audience.city ?? null,
          audienceCities: audience.cities ?? null,
          audienceNeighborhood: audience.neighborhood ?? null,
          audienceRadiusKm: audience.radiusKm ?? null,
          audienceAgeMin: audience.ageMin ?? 18,
          audienceAgeMax: audience.ageMax ?? 65,
          audienceGender: audience.gender ?? "all",
          objective: audience.objective ?? "auto",
          dailyBudget,
          durationDays: days,
          paymentMethod: "wallet",
          paymentStatus: "paid",
          paymentRef,
          campaignStatus: "active",
          adFormat,
          adTitle,
          adDescription: adDescription || null,
          videoUrl,
          startsAt,
          expiresAt,
        })
        .returning();

      await tx
        .update(listingsTable)
        .set({
          ...(listingIdIn ? {} : { title: adTitle, description: adDescription || adTitle }),
          ...boostActivationLifecycle(locked),
          isBoosted: true,
          boostStartAt: startsAt,
          boostExpiresAt: expiresAt,
          boostVideoUrl: videoUrl,
          boostImageUrl: imageUrl,
          boostAdFormat: adFormat,
          boostCtaType: ctaType,
          boostWhatsappNumber: whatsappNumber,
          boostExternalLink: externalLink,
          boostCtaText: ctaText,
          boostAudienceCountry: audience.country,
          boostAudienceState: audience.state ?? null,
          boostAudienceCity: audience.city ?? null,
          boostAudienceCities: audience.cities ?? null,
          boostAudienceNeighborhood: audience.neighborhood ?? null,
          boostAudienceRadiusKm: audience.radiusKm ?? null,
          boostAudienceInterests: audience.interests ?? null,
          boostAudienceAgeMin: audience.ageMin ?? 18,
          boostAudienceAgeMax: audience.ageMax ?? 65,
          boostAudienceGender: audience.gender ?? "all",
          boostAudienceObjective: audience.objective ?? "auto",
          boostAudienceType: audience.audienceType ?? "advantage_plus",
          boostDailyBudget: dailyBudget,
          boostDurationDays: days,
        })
        .where(eq(listingsTable.id, listingId!));

      activatedId = boost.id;
    });
    if (!result.ok) {
      res.status(402).json({
        error: "Insufficient wallet balance",
        code: "INSUFFICIENT_WALLET",
        listingId,
        amountNeeded: budget,
        promoBalance: result.promoBalance,
        realBalance: result.realBalance,
      });
      return;
    }

    res.status(201).json({
      boostId: activatedId,
      listingId,
      status: "active",
      expiresAt: expiresAt.toISOString(),
      estimatedReach: reach,
      promoUsed: result.promoUsed,
      realUsed: result.realUsed,
    });
  } catch (err) {
    if (err instanceof CampaignConflict) {
      res.status(409).json({ error: err.message }); return;
    }
    logger.error({ err }, "booster/campaigns launch failed");
    res.status(500).json({ error: "Failed to launch campaign" });
  }
});

/**
 * Renew an expired campaign with the same video.
 * audienceMode "keep" reuses the previous audience. "modify" applies the submitted audience.
 */
router.post("/booster/campaigns/:id/renew", requireAuth, requireNotRestricted, requireCardNotBlocked, async (req, res): Promise<void> => {
  if (!webBoostCheckout(req)) {
    res.status(403).json({ code: "BOOST_UNAVAILABLE", error: "Paid boosts are unavailable in this app." });
    return;
  }
  const boostId = parseInt(String(req.params.id), 10);
  const userId = req.userId!;
  if (!boostId) { res.status(400).json({ error: "Invalid id" }); return; }

  const [boost] = await db.select().from(boostsTable).where(and(eq(boostsTable.id, boostId), eq(boostsTable.userId, userId)));
  if (!boost) { res.status(404).json({ error: "Campaign not found" }); return; }
  if (boost.paymentStatus !== "paid" && boost.paymentStatus !== "cancelled") {
    res.status(400).json({ error: "Only a finished campaign can be renewed" });
    return;
  }

  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, boost.listingId));
  if (!listing || listing.sellerId !== userId) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  const now = new Date();
  const listingStillActive = !!listing.isBoosted && !!listing.boostExpiresAt && listing.boostExpiresAt > now;
  if (listingStillActive) {
    res.status(409).json({ error: "This video already has an active boost" });
    return;
  }

  const videoUrl = boost.videoUrl || listing.boostVideoUrl;
  if (!videoUrl) {
    res.status(400).json({ error: "This campaign has no video to renew" });
    return;
  }

  if (boost.expiresAt > now || (await enqueueMediaReview({
    ownerId: userId, entityId: listing.id, scope: "boost_video", assetUrl: videoUrl, mediaType: "video",
  })).status === "rejected") {
    res.status(409).json({ error: "This campaign is not eligible for renewal" }); return;
  }
  const days = Number(req.body?.durationDays);
  if (![1, 3, 7].includes(days)) {
    res.status(400).json({ error: "Choose 1, 3 or 7 days" }); return;
  }
  const plan = planFromDays(days);
  const budget = PLAN_META[plan].basePrice;
  if (req.body?.confirmedUsd !== budget) {
    res.status(409).json({ error: "Confirm the current price", amountNeeded: budget }); return;
  }

  const mode = req.body?.audienceMode === "modify" ? "modify" : "keep";
  let audienceType = boost.audienceType === "custom" ? "custom" : "advantage_plus";
  let audienceCountry = boost.audienceCountry ?? req.user?.country ?? listing.country ?? "Haiti";
  let audienceState = boost.audienceState ?? null;
  let audienceCity = boost.audienceCity ?? null;
  let audienceCities = boost.audienceCities ?? null;
  let audienceNeighborhood = boost.audienceNeighborhood ?? null;
  let audienceRadiusKm = boost.audienceRadiusKm ?? null;
  let audienceInterests = boost.audienceInterests ?? null;
  let audienceAgeMin = boost.audienceAgeMin ?? 18;
  let audienceAgeMax = boost.audienceAgeMax ?? 65;
  let audienceGender = boost.audienceGender ?? "all";
  let objective = boost.objective ?? "auto";

  if (mode === "modify") {
    const audienceCheck = validateAudience(
      { ...req.body?.audience, country: req.body?.audience?.country ?? req.user?.country },
      req.user?.country,
    );
    if (!audienceCheck.ok) { res.status(400).json({ error: audienceCheck.error }); return; }
    const audience = audienceCheck.audience;
    audienceType = audience.audienceType === "custom" ? "custom" : "advantage_plus";
    audienceCountry = audience.country;
    audienceState = audience.state ?? null;
    audienceCity = audience.city ?? null;
    audienceCities = audience.cities ?? null;
    audienceNeighborhood = audience.neighborhood ?? null;
    audienceRadiusKm = audience.radiusKm ?? null;
    audienceInterests = audience.interests ?? null;
    audienceAgeMin = audience.ageMin ?? 18;
    audienceAgeMax = audience.ageMax ?? 65;
    audienceGender = audience.gender ?? "all";
    objective = audience.objective ?? "auto";
  }

  const startsAt = now;
  const expiresAt = new Date(startsAt.getTime() + days * 86_400_000);
  const paymentRef = `booster-renew-${userId}-${boostId}-${Date.now()}`;

  try {
    let activatedId = 0;
    const result = await deductWalletHybrid(userId, budget, `Renew boost #${boostId}`, "boost_debit", userId, async (tx) => {
      const locked = await lockBoostListing(tx, listing.id, userId);
      const [created] = await tx.insert(boostsTable).values({
        listingId: listing.id,
        userId,
        plan,
        price: budget,
        budget,
        audienceType,
        audienceCountry,
        audienceState,
        audienceCity,
        audienceCities,
        audienceNeighborhood,
        audienceRadiusKm,
        audienceAgeMin,
        audienceAgeMax,
        audienceGender,
        audienceInterests,
        objective,
        dailyBudget: dailyBudgetFromTotal(budget, plan),
        durationDays: days,
        paymentMethod: "wallet",
        paymentStatus: "paid",
        paymentRef,
        campaignStatus: "active",
        adFormat: boost.adFormat ?? "video",
        videoUrl,
        adTitle: boost.adTitle ?? listing.title,
        adDescription: boost.adDescription,
        startsAt,
        expiresAt,
      }).returning();

      const activatedAudience = listingAudienceFieldsForActivation({
        audienceType,
        audienceCountry,
        audienceState,
        audienceCity,
        audienceCities,
        audienceNeighborhood,
        audienceRadiusKm,
      });

      await tx.update(listingsTable).set({
        ...boostActivationLifecycle(locked),
        isBoosted: true,
        boostStartAt: startsAt,
        boostExpiresAt: expiresAt,
        boostVideoUrl: videoUrl,
        boostAudienceAgeMin: audienceAgeMin,
        boostAudienceAgeMax: audienceAgeMax,
        boostAudienceGender: audienceGender,
        boostAudienceInterests: audienceInterests,
        boostAudienceObjective: objective,
        boostDailyBudget: dailyBudgetFromTotal(budget, plan),
        boostDurationDays: days,
        ...activatedAudience,
      }).where(eq(listingsTable.id, listing.id));

      await tx.update(boostsTable).set({ campaignStatus: "completed" }).where(eq(boostsTable.id, boostId));

      activatedId = created.id;
    });
    if (!result.ok) {
      res.status(402).json({
        error: "Insufficient wallet balance",
        code: "INSUFFICIENT_WALLET",
        amountNeeded: budget,
      });
      return;
    }

    res.status(201).json({
      boostId: activatedId,
      listingId: listing.id,
      status: "active",
      audienceMode: mode,
      startsAt: startsAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      budget,
      durationDays: days,
    });
  } catch (err) {
    if (err instanceof CampaignConflict) {
      res.status(409).json({ error: err.message }); return;
    }
    logger.error({ err }, "booster campaign renew failed");
    res.status(500).json({ error: "Failed to renew campaign" });
  }
});

/** Pause / resume an owned active campaign (no refund). */
router.post("/booster/campaigns/:id/pause", requireAuth, async (req, res): Promise<void> => {
  const boostId = parseInt(String(req.params.id), 10);
  const userId = req.userId!;
  if (!boostId) { res.status(400).json({ error: "Invalid id" }); return; }
  const [boost] = await db.select().from(boostsTable).where(and(eq(boostsTable.id, boostId), eq(boostsTable.userId, userId)));
  if (!boost) { res.status(404).json({ error: "Campaign not found" }); return; }
  if (boost.paymentStatus !== "paid") { res.status(400).json({ error: "Only paid campaigns can be paused" }); return; }
  await db.update(boostsTable).set({ campaignStatus: "paused" }).where(eq(boostsTable.id, boostId));
  await db.update(listingsTable).set({ isBoosted: false }).where(eq(listingsTable.id, boost.listingId));
  res.json({ ok: true, status: "paused" });
});

router.post("/booster/campaigns/:id/resume", requireAuth, async (req, res): Promise<void> => {
  const boostId = parseInt(String(req.params.id), 10);
  const userId = req.userId!;
  if (!boostId) { res.status(400).json({ error: "Invalid id" }); return; }
  const [boost] = await db.select().from(boostsTable).where(and(eq(boostsTable.id, boostId), eq(boostsTable.userId, userId)));
  if (!boost) { res.status(404).json({ error: "Campaign not found" }); return; }
  if (boost.campaignStatus !== "paused" || boost.paymentStatus !== "paid") {
    res.status(400).json({ error: "Only paused paid campaigns can be resumed" }); return;
  }
  if (boost.expiresAt <= new Date()) {
    res.status(400).json({ error: "Campaign already expired" }); return;
  }
  await db.update(boostsTable).set({ campaignStatus: "active" }).where(eq(boostsTable.id, boostId));
  await db.update(listingsTable).set({
    isBoosted: true,
    boostExpiresAt: boost.expiresAt,
    boostStartAt: boost.startsAt ?? new Date(),
  }).where(eq(listingsTable.id, boost.listingId));
  res.json({ ok: true, status: "active" });
});

/** Track view / click / skip events */
router.post("/booster/events", optionalAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.body?.listingId ?? ""), 10);
  const type = String(req.body?.type ?? "");
  if (!listingId || !["view", "click", "skip", "video_view"].includes(type)) {
    res.status(400).json({ error: "listingId and type required" }); return;
  }

  try {
    if (type === "click") {
      await db.execute(sql`UPDATE boosts SET clicks = clicks + 1 WHERE listing_id = ${listingId} AND payment_status = 'paid' AND expires_at > now()`);
    } else if (type === "skip") {
      await db.execute(sql`UPDATE boosts SET skips = skips + 1 WHERE listing_id = ${listingId} AND payment_status = 'paid' AND expires_at > now()`);
    } else if (type === "video_view") {
      await db.execute(sql`UPDATE boosts SET video_views = video_views + 1 WHERE listing_id = ${listingId} AND payment_status = 'paid' AND expires_at > now()`);
    } else {
      await db.execute(sql`UPDATE boosts SET impressions = impressions + 1 WHERE listing_id = ${listingId} AND payment_status = 'paid' AND expires_at > now()`);
    }
    if (type === "view" || type === "video_view") {
      await db.execute(sql`UPDATE listings SET view_count = view_count + 1 WHERE id = ${listingId}`);
    }
    res.json({ ok: true });
  } catch (err) {
    logger.warn({ err }, "booster event failed");
    res.status(500).json({ error: "Failed to record event" });
  }
});

export default router;
