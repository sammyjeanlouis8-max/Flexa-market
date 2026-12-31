import { activeAudienceLimit, IMAGE_DRAFT_METHOD, IMPRESSIONS_PER_USD, isProductPhotoDraft, productBoostPhoto } from "../lib/nativeProductBoost";
import { musicEnabled, musicUnavailable } from "../lib/musicFeature";
import { webBoostCheckout, CampaignConflict, lockBoostListing, boostActivationLifecycle } from "../lib/boostCheckout";
import { Router } from "express";
import { db, listingsTable, boostsTable, transactionsTable, notificationsTable, usersTable, platformSettingsTable, promoWalletTable, walletTransactionsTable } from "@workspace/db";
import { eq, and, desc, sql, isNotNull, isNull, ne, gt, lte, or } from "drizzle-orm";
import { deductWalletHybrid } from "./wallet";
import { requireAuth, optionalAuth, requireNotRestricted, requireCardNotBlocked, getRole, hasRole } from "../middlewares/auth";
import { getAdminScopeCountries, hasGlobalCountryAdminScope } from "../lib/adminScope";
import {
  VALID_PLANS, VALID_PAY_METHODS, PLAN_META, HAITI_DEPARTMENTS, VALID_RADIUS_KM,
  getAllowedMethods, validateAudience, validateBudget, countEligibleAudienceUsers,
  dailyBudgetFromTotal, LARGE_BOOST_BUDGET_USD,
  NATIVE_VIDEO_BOOST_PLANS, validateNativeVideoBoostPricing,
  nativeVideoBoostPlanIdForProduct,
  type Plan, type PayMethod,
} from "../lib/boostTargeting";
import { nativeCampaignPayment, cancellationCreditUsd, isNativeStorePayment } from "../lib/storePurchasePolicy";
import { verifyNativeVideoBoostPurchase, isVideoDraft } from "../lib/nativeVideoBoostPurchase";
import { getStripeClient } from "../lib/stripeClient";
import { handleCheckoutCompleted } from "./stripeCheckout";
import { logger } from "../lib/logger";
import { extractWasabiKey } from "../lib/s3";
import { videoThumbnailPath } from "../lib/videoPoster";
import { canonicalizeReusedListingBoostVideo, verifyAndCanonicalizeBoostVideoUrl } from "../lib/boostVideoAsset";
import {
  buildBoostGpsFix,
  isInterstitialEligibleForGeoPlaces,
  listingAudienceFieldsForActivation,
  resolveBoostInitiateGeo,
  resolveInterstitialViewerScope,
} from "../lib/boostDelivery";
import {
  enqueueMediaReview,
  isMediaPubliclyAllowed,
} from "../lib/mediaReviewService";

/**
 * Resolve a stored boostVideoUrl to a playable URL.
 * Wasabi URLs are routed through the same-origin Range endpoint.
 * Unresolvable objectPath session IDs (/objects/uploads/…) return null.
 */
async function resolveBoostVideoUrl(
  raw: string | null,
  opts: { bypassPublicGate?: boolean } = {},
): Promise<string | null> {
    if (!raw) return null;
    if (!opts.bypassPublicGate && !(await isMediaPubliclyAllowed(raw))) return null;
    if (raw.startsWith("/objects/") || raw.startsWith("/api/storage/objects/")) {
      return null;
    }
    const wasabiKey = extractWasabiKey(raw);
    if (wasabiKey !== null) {
      return `/api/storage/video-stream?key=${encodeURIComponent(wasabiKey)}`;
    }
    return raw;
    }

async function enqueueBoostVideo(ownerId: number, listingId: number, videoUrl: string | null) {
  if (!videoUrl) return;
  await enqueueMediaReview({
    ownerId,
    scope: "boost_video",
    entityId: listingId,
    assetUrl: videoUrl,
    mediaType: "video",
  }).catch((err) => logger.warn({ err, listingId }, "enqueue boost video failed"));
}

const BOOST_BASE_URL = (() => {
  if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL;
  const domain = process.env.REPLIT_DOMAINS?.split(",")[0];
  return domain ? `https://${domain}` : "https://flexamarket.com";
})();

const router = Router();

router.get("/boost/methods", requireAuth, async (req, res): Promise<void> => {
  const country = req.user?.country ?? null;
  res.json({
    country,
    allowedMethods: getAllowedMethods(country),
    haitiDepartments: country === "Haiti" ? HAITI_DEPARTMENTS : null,
    validRadiusKm: VALID_RADIUS_KM,
    // Web / listing boost catalog (unchanged).
    plans: Object.entries(PLAN_META).map(([id, m]) => ({ id, days: m.days, basePrice: m.basePrice })),
    // Native Boost Video fixed IAP catalog (does not alter web pricing).
    nativeVideoPlans: Object.entries(NATIVE_VIDEO_BOOST_PLANS).map(([id, m]) => ({
      id,
      days: m.days,
      basePrice: m.amountUsd,
      amountUsd: m.amountUsd,
      iapProductId: m.iapProductId,
      label: m.label,
    })),
  });
});

/** Quote + IAP product mapping for native video boosts (store billing). */
router.post("/boost/native-video/quote", requireAuth, async (req, res): Promise<void> => {
  const check = validateNativeVideoBoostPricing({
    planId: req.body?.planId ?? req.body?.plan,
    budget: req.body?.budget,
    durationDays: req.body?.durationDays,
  });
  if (!check.ok) {
    res.status(400).json({ error: check.error, code: "NATIVE_VIDEO_BOOST_PRICING" });
    return;
  }
  res.json({
    pricingChannel: "native_video",
    planId: check.planId,
    durationDays: check.days,
    amountUsd: check.amountUsd,
    currency: "USD",
    iapProductId: check.iapProductId,
    paymentRequirement: "apple_or_google_iap",
    note: "Native video boosts must use App Store / Google Play in-app purchase for the matched SKU. Wallet checkout is not permitted on store builds.",
  });
});

/** Activate a draft Video Boost after a verified StoreKit / Play purchase. */
router.post("/boost/native-video/activate", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const userId = req.user!.id;
  const boostId = Number(req.body?.boostId);
  const productId = typeof req.body?.productId === "string" ? req.body.productId.trim() : "";
  const transactionId = typeof req.body?.transactionId === "string" ? req.body.transactionId.trim() : "";
  const planId = nativeVideoBoostPlanIdForProduct(productId);
  if (!Number.isSafeInteger(boostId) || boostId <= 0 || !planId || !transactionId) {
    res.status(400).json({ error: "A draft campaign and Video Boost product are required." });
    return;
  }

  const [boost] = await db.select().from(boostsTable).where(eq(boostsTable.id, boostId));
  if (!boost || boost.userId !== userId) {
    res.status(404).json({ error: "Campaign not found" });
    return;
  }
  const wasSandbox = boost.paymentStatus === "sandbox" && boost.paymentMethod === "iap_sandbox";
  if (wasSandbox || (boost.paymentStatus === "paid" && boost.campaignStatus === "active")) {
    if (boost.paymentRef !== transactionId || boost.plan !== planId) {
      res.status(409).json({ error: "Campaign already paid with another transaction." });
      return;
    }
    res.json({ boostId: boost.id, listingId: boost.listingId, status: wasSandbox ? "sandbox" : "active" });
    return;
  }
  const terms = NATIVE_VIDEO_BOOST_PLANS[planId];
  const photoDraft = isProductPhotoDraft(boost, planId, terms);
  if (!photoDraft && !isVideoDraft(boost, planId)) {
    res.status(409).json({ error: "A matching draft campaign is required." });
    return;
  }
  const verified = await verifyNativeVideoBoostPurchase({ userId, productId, transactionId });
  if (!verified.ok) {
    const status = verified.reason === "unconfigured" ? 503 : verified.reason === "upstream" ? 502 : 402;
    res.status(status).json({ error: verified.error, code: verified.reason });
    return;
  }

  // QA-only safety guard: never activate a real store purchase in isolated staging.
  if (process.env.FLEXA_BOOST_QA === "1" && !verified.sandbox) {
    res.status(403).json({ error: "Only genuine sandbox purchases are accepted in Boost QA." });
    return;
  }

  if (verified.transactionId) {
    const [used] = await db
      .select({ id: boostsTable.id })
      .from(boostsTable)
      .where(eq(boostsTable.paymentRef, verified.transactionId));
    if (used && used.id !== boost.id) {
      res.status(409).json({ error: "This store purchase was already used for another campaign." });
      return;
    }
  }

  if (!verified.sandbox && boost.videoUrl && boost.listingId) {
    const review = await enqueueMediaReview({
      ownerId: userId,
      entityId: boost.listingId,
      scope: "boost_video",
      assetUrl: boost.videoUrl,
      mediaType: "video",
    });
    if (review.status === "rejected") {
      res.status(409).json({ error: "Video rejected" });
      return;
    }
  }

  const startsAt = new Date();
  const expiresAt = new Date(startsAt.getTime() + NATIVE_VIDEO_BOOST_PLANS[planId].days * 86_400_000);
  const audienceFields = listingAudienceFieldsForActivation(boost);

  const activated = await db.transaction(async (tx) => {
    const listing = await lockBoostListing(tx, boost.listingId, userId);
    const photo = photoDraft ? productBoostPhoto(listing, userId, boost.audienceCountry) : null;
    if (photoDraft && !photo) return false;
    const [updated] = await tx
      .update(boostsTable)
      .set({
        plan: planId,
        ...nativeCampaignPayment(verified.sandbox, verified.grossUsd),
        budget: NATIVE_VIDEO_BOOST_PLANS[planId].amountUsd,
        durationDays: NATIVE_VIDEO_BOOST_PLANS[planId].days,
        paymentRef: verified.transactionId,
        startsAt,
        expiresAt,
      })
      .where(and(eq(boostsTable.id, boost.id), eq(boostsTable.userId, userId),
        eq(boostsTable.paymentStatus, "draft"), eq(boostsTable.campaignStatus, "draft"),
        eq(boostsTable.plan, planId), eq(boostsTable.listingId, boost.listingId),
        photoDraft
          ? and(eq(boostsTable.paymentMethod, IMAGE_DRAFT_METHOD), eq(boostsTable.adFormat, "image"),
              eq(boostsTable.budget, terms.amountUsd), eq(boostsTable.durationDays, terms.days),
              isNull(boostsTable.videoUrl))
          : and(eq(boostsTable.videoUrl, boost.videoUrl!), eq(boostsTable.adFormat, "video")),
        isNull(boostsTable.paymentRef)))
      .returning({ id: boostsTable.id });
    if (!updated) return false;
    // Keep the receipt for safe retries without advertising a test campaign.
    if (verified.sandbox) return true;
    if (boost.listingId) {
      await tx
        .update(listingsTable)
        .set({
          isBoosted: true,
          boostStartAt: startsAt,
          boostExpiresAt: expiresAt,
          boostVideoUrl: boost.videoUrl,
          boostImageUrl: photo,
          boostAdFormat: photoDraft ? "image" : "video",
          boostDailyBudget: dailyBudgetFromTotal(terms.amountUsd, planId),
          ...(photoDraft ? { boostCtaType: "buy_now", boostExternalLink: null,
            boostWhatsappNumber: null, boostCtaText: null } : {}),
          ...audienceFields,
          boostDurationDays: NATIVE_VIDEO_BOOST_PLANS[planId].days,
          ...boostActivationLifecycle(listing),
        })
        .where(eq(listingsTable.id, boost.listingId));
    }
    return true;
  }).catch(err => {
    if (err instanceof CampaignConflict || (err?.cause ?? err)?.constraint === "boosts_payment_ref_unique_idx") return false;
    throw err;
  });
  if (!activated) {
    res.status(409).json({ error: "Campaign or payment changed. Refresh and retry." });
    return;
  }

  res.json({ boostId: boost.id, listingId: boost.listingId, status: verified.sandbox ? "sandbox" : "active" });
});

router.post("/boost/estimate", requireAuth, async (req, res): Promise<void> => {
  const plan = req.body.plan as Plan;
  if (!VALID_PLANS.includes(plan)) { res.status(400).json({ error: "Invalid plan" }); return; }
  // Admins may target any country; regular users are locked to their own.
  const isAdmin = !!req.user?.isSuperAdmin;
  const effectiveCountry = isAdmin
    ? (typeof req.body.audience?.country === "string" ? req.body.audience.country : req.user?.country)
    : req.user?.country;
  const audienceBody = { ...req.body.audience, country: effectiveCountry };
  const audienceCheck = validateAudience(audienceBody, effectiveCountry);
  if (!audienceCheck.ok) { res.status(400).json({ error: audienceCheck.error }); return; }
  const budgetCheck = validateBudget(req.body.budget, plan);
  if (!budgetCheck.ok) { res.status(400).json({ error: budgetCheck.error }); return; }
  const budget = budgetCheck.budget;
  const durationDays = PLAN_META[plan].days;
  const dailyBudget = dailyBudgetFromTotal(budget, plan);
  const activeOnly = req.body.activeOnly === true;
  let eligibleUsers = 0;
  try {
    const counted = await countEligibleAudienceUsers(db, usersTable, audienceCheck.audience,
      activeOnly ? { days: durationDays, sellerId: req.user!.id } : undefined);
    eligibleUsers = counted.eligibleUsers;
  } catch (err) {
    logger.warn({ err }, "boost/estimate audience count failed");
    eligibleUsers = 0;
  }
  if (activeOnly) {
    const activeReach = activeAudienceLimit(eligibleUsers, budget);
    res.json({ activeReach, estimatedReach: activeReach ?? 0, durationDays, budget, dailyBudget,
      platformFeeUsd: 0, amountPayable: budget, reachSource: "recent_activity" });
    return;
  }
  res.json({
    /** Real eligible Flexa Market users matching this geo audience (Postgres). */
    estimatedReach: eligibleUsers,
    eligibleUsers,
    reachSource: "users",
    durationDays,
    budget,
    dailyBudget,
    platformFeeUsd: 0,
    amountPayable: budget,
    largeBudget: budgetCheck.largeBudget,
    // Reach is eligible-user count only — never a guarantee of views, clicks, or sales.
    estimateDisclaimer:
      "Estimated eligible audience from real Flexa Market users. Views, clicks, and sales are not guaranteed.",
  });
});

router.post("/listings/:id/boost/initiate", requireAuth, requireNotRestricted, requireCardNotBlocked, async (req, res): Promise<void> => {
  if (!webBoostCheckout(req)) {
    res.status(403).json({ code: "BOOST_UNAVAILABLE", error: "Paid boosts are unavailable in this app." });
    return;
  }
  const listingId = parseInt(String(req.params.id), 10);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }
  // Boosts/ads only for publicly discoverable (published) listings — no platform bypass.
  if (
    listing.status !== "available" ||
    listing.moderationStatus !== "approved" ||
    ["suspended", "archived", "rejected", "pending_review"].includes((listing as any).lifecycleStatus ?? "")
  ) {
    res.status(403).json({
      error: "Only approved, published listings can be boosted.",
      code: "LISTING_NOT_ELIGIBLE_FOR_BOOST",
    });
    return;
  }
  const isAdmin = !!req.user?.isSuperAdmin;

  // Guard against double-submit: if there is already a boost for this listing
  // in 'processing' state created within the last 2 minutes, reject immediately.
  // 'processing' is set transiently during wallet activation; it prevents two
  // concurrent requests from both deducting the wallet and activating the boost.
  const [inFlight] = await db
    .select({ id: boostsTable.id })
    .from(boostsTable)
    .where(
      and(
        eq(boostsTable.listingId, listingId),
        eq(boostsTable.userId, req.userId!),
        eq(boostsTable.paymentStatus, "processing"),
        sql`${boostsTable.createdAt} > NOW() - INTERVAL '2 minutes'`,
      )
    )
    .limit(1);
  if (inFlight) {
    res.status(429).json({ error: "A boost is already being processed. Wait a moment and try again." });
    return;
  }

  const plan = req.body.plan as Plan;
  const paymentMethod = req.body.paymentMethod as PayMethod;
  if (!VALID_PLANS.includes(plan)) { res.status(400).json({ error: "Invalid plan" }); return; }
  if (!VALID_PAY_METHODS.includes(paymentMethod)) { res.status(400).json({ error: "Invalid payment method" }); return; }

  // Admins can use any payment method regardless of their own country.
  if (!isAdmin) {
    const allowed = getAllowedMethods(req.user?.country);
    if (!allowed.includes(paymentMethod)) {
      res.status(403).json({ error: "Payment method not available in your country", country: req.user?.country ?? null, allowedMethods: allowed });
      return;
    }
  }

  // Admins can boost for any country; non-admins are locked to their account country.
  const audienceCountry = isAdmin
    ? (typeof req.body.audience?.country === "string" ? req.body.audience.country : req.user?.country)
    : req.user?.country;

  // Custom / map targeting: honor wizard selections (department, cities, radius).
  // Advantage+ (automatic): country-wide — never pin to the seller's home geo.
  const audienceType =
    req.body.audience?.audienceType === "custom" ? "custom" : "advantage_plus";
  const bodyState =
    typeof req.body.audience?.state === "string" ? req.body.audience.state.trim() : "";
  const bodyStates = Array.isArray(req.body.audience?.states)
    ? (req.body.audience.states as unknown[])
        .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
        .map((s) => s.trim())
    : [];
  const bodyCity =
    typeof req.body.audience?.city === "string" ? req.body.audience.city.trim() : "";
  const bodyCities = Array.isArray(req.body.audience?.cities)
    ? (req.body.audience.cities as unknown[]).filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    : [];

  const initiateGeo = resolveBoostInitiateGeo({
    audienceType,
    bodyState,
    bodyStates,
    bodyCity,
    bodyCities,
    // Custom only: admins may fall back to their profile region; merchants must pick.
    fallbackState: audienceType === "custom" && isAdmin ? (req.user?.state ?? null) : null,
    fallbackCity: null,
  });
  const resolvedState = initiateGeo.state;
  const resolvedCity = initiateGeo.city;

  const audienceBody = {
    ...req.body.audience,
    audienceType,
    country: audienceCountry,
    // Advantage+: force country-wide even if the client still sends home geo.
    state: resolvedState,
    states: audienceType === "custom"
      ? (bodyStates.length > 0 ? bodyStates : (bodyState ? undefined : req.body.audience?.states))
      : [],
    city: resolvedCity,
    cities: audienceType === "custom"
      ? (bodyCities.length > 0 ? bodyCities : (initiateGeo.cities ?? req.body.audience?.cities))
      : [],
  };
  const audienceCheck = validateAudience(audienceBody, audienceCountry);
  if (!audienceCheck.ok) { res.status(400).json({ error: audienceCheck.error }); return; }
  const budgetCheck = validateBudget(req.body.budget, plan);
  if (!budgetCheck.ok) { res.status(400).json({ error: budgetCheck.error }); return; }

  const audience = audienceCheck.audience;
  const budget = budgetCheck.budget;
  const planMeta = PLAN_META[plan];
  const dailyBudget = dailyBudgetFromTotal(budget, plan);
  const expiresAt = new Date(Date.now() + planMeta.days * 24 * 60 * 60 * 1000);
  let reach = 0;
  try {
    reach = (await countEligibleAudienceUsers(db, usersTable, audience)).eligibleUsers;
  } catch (err) {
    logger.warn({ err }, "boost/initiate audience count failed");
  }
  if (budgetCheck.largeBudget) {
    logger.warn(
      { userId: req.userId, listingId, budget, threshold: LARGE_BOOST_BUDGET_USD },
      "Large booster budget submitted",
    );
  }

  // Optional promo video normalized by the authenticated Boost upload pipeline.
  // Stored immediately so value survives an abandoned payment.
  //
  // The short-lived proof binds the completed H.264/AAC Wasabi object to this
  // uploader. We persist only the canonical URL after verification.
  //
  // We always WRITE the column (treating undefined as null) so omitting the
  // field from a re-initiate clears any stale URL — otherwise a seller could
  // boost again with no video and the previous video would silently keep
  // running.
  const rawVideo = req.body?.videoUrl;
  let videoUrl: string | null = null;
  if (req.body?.reuseListingVideo === true) {
    if (listing.isBoosted && listing.boostExpiresAt && listing.boostExpiresAt > new Date()) {
      res.status(409).json({ error: "A campaign is already running for this product." }); return;
    }
    videoUrl = typeof rawVideo === "string" ? canonicalizeReusedListingBoostVideo(rawVideo, listing.listingVideoUrl) : null;
    if (!videoUrl) { res.status(409).json({ error: "The existing product video is unavailable or has changed." }); return; }
  } else if (typeof rawVideo === "string") {
    const v = rawVideo.trim();
    if (v.length > 0) {
      videoUrl = verifyAndCanonicalizeBoostVideoUrl(v, req.userId!);
      if (!videoUrl) {
        res.status(400).json({ error: "Video must be a completed normalized Boost upload." });
        return;
      }
    }
  }
  const reuseListingPhoto = req.body?.reuseListingPhoto === true;
  const photo = reuseListingPhoto && !videoUrl && paymentMethod === "wallet"
    ? productBoostPhoto(listing, req.userId!, audience.country) : null;
  if (reuseListingPhoto && !photo) {
    res.status(409).json({ error: "An available product with an approved photo is required." }); return;
  }
  const creative = { boostVideoUrl: videoUrl, boostImageUrl: photo, boostAdFormat: photo ? "image" : "video" };
  if (paymentMethod !== "wallet") await db.update(listingsTable)
    .set(creative)
    .where(eq(listingsTable.id, listingId));
  await enqueueBoostVideo(req.userId!, listingId, videoUrl);

  const [boost] = await db.insert(boostsTable).values({
    listingId,
    userId: req.userId!,
    plan,
    price: budget,
    budget,
    dailyBudget,
    durationDays: planMeta.days,
    estimatedReach: reach,
    audienceType: audience.audienceType ?? "advantage_plus",
    audienceName: audience.audienceName ?? null,
    audienceCountry: audience.country,
    audienceState: audience.state ?? null,
    audienceCity: audience.city ?? null,
    audienceCities: audience.cities ?? null,
    audienceNeighborhood: audience.neighborhood ?? null,
    audienceRadiusKm: audience.radiusKm ?? null,
    audienceInterests: audience.interests ?? null,
    audienceAgeMin: audience.ageMin ?? 18,
    audienceAgeMax: audience.ageMax ?? 65,
    audienceGender: audience.gender ?? "all",
    objective: audience.objective ?? "auto",
    videoUrl,
    adFormat: creative.boostAdFormat,
    paymentMethod,
    paymentStatus: "pending",
    expiresAt,
  }).returning();

  // Paid wallet activation applies the audience inside the debit transaction.
  if (paymentMethod !== "wallet") await db.update(listingsTable).set({
    boostAudienceCountry: audience.country,
    boostAudienceState: audience.state ?? null,
    boostAudienceCities: audience.cities ?? null,
    boostAudienceCity: audience.city ?? null,
    boostAudienceNeighborhood: audience.neighborhood ?? null,
    boostAudienceRadiusKm: audience.radiusKm ?? null,
    boostAudienceInterests: audience.interests ?? null,
    boostAudienceAgeMin: audience.ageMin ?? null,
    boostAudienceAgeMax: audience.ageMax ?? null,
    boostAudienceGender: audience.gender ?? "all",
    boostAudienceObjective: audience.objective ?? "auto",
    boostAudienceType: audience.audienceType ?? "advantage_plus",
    boostDailyBudget: dailyBudget,
  }).where(eq(listingsTable.id, listingId));

  // ── Wallet instant pay (promo-first, then real balance) ──────────────────
  if (paymentMethod === "wallet") {
    // Claim the boost slot atomically: transition pending → processing so that
    // any concurrent request hitting the in-flight guard above returns 429.
    const [claimed] = await db
      .update(boostsTable)
      .set({ paymentStatus: "processing" })
      .where(and(eq(boostsTable.id, boost.id), eq(boostsTable.paymentStatus, "pending")))
      .returning({ id: boostsTable.id });
    if (!claimed) {
      // Another request already claimed this boost record — bail out safely.
      res.status(429).json({ error: "Boost deja an tren tretman" });
      return;
    }

    const paymentRef = `WBOOST-${boost.id}-${Date.now()}`;
    let result;
    try {
      result = await deductWalletHybrid(req.userId!, budget, `Boost ${plan} pou lis #${listingId}`, "boost_debit", req.userId!, async (tx) => {
        await lockBoostListing(tx, listingId, req.userId!);
        await tx.update(boostsTable).set({ paymentStatus: "paid", paymentRef }).where(eq(boostsTable.id, boost.id));
        const activatedAudience = listingAudienceFieldsForActivation({
          audienceType: audience.audienceType,
          audienceCountry: audience.country,
          audienceState: audience.state,
          audienceCity: audience.city,
          audienceCities: audience.cities,
          audienceNeighborhood: audience.neighborhood,
          audienceRadiusKm: audience.radiusKm,
        });
        await tx.update(listingsTable).set({
          isBoosted: true,
          ...creative,
          boostStartAt: new Date(),
          boostExpiresAt: expiresAt,
          ...activatedAudience,
          boostAudienceType: audience.audienceType ?? "advantage_plus",
          boostAudienceInterests: audience.interests ?? null,
          boostAudienceAgeMin: audience.ageMin ?? null,
          boostAudienceAgeMax: audience.ageMax ?? null,
          boostAudienceGender: audience.gender ?? "all",
          boostAudienceObjective: audience.objective ?? "auto",
          boostDailyBudget: dailyBudget,
        }).where(eq(listingsTable.id, listingId));
      });
    } catch (err) {
      await db.update(boostsTable).set({ paymentStatus: "pending" }).where(and(eq(boostsTable.id, boost.id), eq(boostsTable.paymentStatus, "processing")));
      if (err instanceof CampaignConflict) { res.status(409).json({ error: err.message }); return; }
      throw err;
    }

    if (!result.ok) {
      // Deduction failed — roll back processing status so the seller can try again
      await db.update(boostsTable).set({ paymentStatus: "pending" }).where(eq(boostsTable.id, boost.id)).catch(() => {});
      const total = result.promoBalance + result.realBalance;
      res.status(402).json({
        error: "Balans pa ase (promo + reyèl)",
        code: "INSUFFICIENT_WALLET",
        promoBalance: parseFloat(result.promoBalance.toFixed(2)),
        realBalance: parseFloat(result.realBalance.toFixed(2)),
        totalBalance: parseFloat(total.toFixed(2)),
        requiredUsd: parseFloat(budget.toFixed(2)),
        shortfallUsd: parseFloat((budget - total).toFixed(2)),
      });
      return;
    }

    await db.insert(notificationsTable).values({
      userId: req.userId!, actorId: req.userId!, type: "boost_approved", listingId,
    }).catch(() => {});

    res.json({
      boostId: boost.id,
      activated: true,
      plan: boost.plan,
      price: boost.price,
      budget,
      dailyBudget,
      durationDays: planMeta.days,
      platformFeeUsd: 0,
      amountPayable: budget,
      estimatedReach: reach,
      largeBudget: budgetCheck.largeBudget,
      audience,
      paymentMethod: "wallet",
      paymentRef,
      promoUsed: result.promoUsed,
      realUsed: result.realUsed,
      expiresAt: expiresAt.toISOString(),
    });
    return;
  }

  let walletAddress: string | undefined;
  if (paymentMethod === "usdt") {
    const [walletRow] = await db.select().from(platformSettingsTable)
      .where(eq(platformSettingsTable.key, "usdt_trx_wallet_address"));
    walletAddress = walletRow?.value ?? undefined;
  }

  res.json({
    boostId: boost.id,
    plan: boost.plan,
    price: boost.price,
    budget: boost.budget,
    dailyBudget,
    durationDays: planMeta.days,
    platformFeeUsd: 0,
    amountPayable: budget,
    largeBudget: budgetCheck.largeBudget,
    estimatedReach: boost.estimatedReach,
    audience,
    paymentMethod: boost.paymentMethod,
    expiresAt: boost.expiresAt.toISOString(),
    walletAddress,
  });
});

router.post("/listings/:id/boost/confirm", requireAuth, async (req, res): Promise<void> => {
  if (!webBoostCheckout(req)) {
    res.status(403).json({ code: "BOOST_UNAVAILABLE", error: "Paid boosts are unavailable in this app." });
    return;
  }
  const listingId = parseInt(String(req.params.id), 10);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const boostId = parseInt(req.body.boostId, 10);
  const paymentRef = String(req.body.paymentRef ?? "").trim();
  if (!boostId || !paymentRef) { res.status(400).json({ error: "boostId and paymentRef required" }); return; }
  if (paymentRef.length < 6) { res.status(400).json({ error: "Invalid payment reference" }); return; }

  const [boost] = await db.select().from(boostsTable).where(
    and(eq(boostsTable.id, boostId), eq(boostsTable.listingId, listingId))
  );
  if (!boost) { res.status(404).json({ error: "Boost order not found" }); return; }
  if (boost.paymentStatus === "paid") { res.status(400).json({ error: "Already paid" }); return; }
  if (boost.paymentStatus === "pending_review") { res.status(400).json({ error: "Payment already submitted — awaiting admin review" }); return; }
  if (boost.paymentStatus === "rejected") { res.status(400).json({ error: "This boost was rejected. Please start a new boost." }); return; }

  // Move boost to "pending_review" — payment reference is recorded so admin
  // can cross-check it against MonCash / Stripe dashboards, but the listing
  // is NOT marked isBoosted until an admin explicitly approves the payment.
  // This prevents fraudulent self-confirmations (e.g. a fake MonCash code).
  let updatedBoost: typeof boostsTable.$inferSelect | null = null;
  try {
    updatedBoost = await db.transaction(async (tx) => {
      const upd = await tx.update(boostsTable)
        .set({ paymentStatus: "pending_review", paymentRef })
        .where(and(eq(boostsTable.id, boost.id), eq(boostsTable.paymentStatus, "pending")))
        .returning();
      if (upd.length === 0) {
        throw Object.assign(new Error("ALREADY_SUBMITTED"), { httpStatus: 400, body: { error: "Payment reference already submitted" } });
      }

      // Record the pending transaction for audit; status stays "pending"
      // until admin approves and it becomes "completed".
      await tx.insert(transactionsTable).values({
        userId: req.userId!,
        listingId,
        type: "boost",
        amount: boost.price,
        currency: boost.audienceCountry === "Haiti" ? "HTG" : "USD",
        paymentMethod: boost.paymentMethod,
        paymentStatus: "pending",
        paymentRef,
        description: `Boost ${boost.plan} for listing #${listingId} — pending review`,
      });

      return upd[0];
    });
  } catch (e: any) {
    if (e?.httpStatus) { res.status(e.httpStatus).json(e.body); return; }
    if (e?.code === "23505" || /unique/i.test(String(e?.message))) {
      res.status(409).json({ error: "This payment reference has already been used" }); return;
    }
    req.log.error({ err: e }, "[boost/confirm] transaction failed");
    res.status(500).json({ error: "Could not confirm boost" }); return;
  }

  // Notify the seller that their boost is under review.
  await db.insert(notificationsTable).values({
    userId: req.userId!, actorId: req.userId!, type: "boost_pending_review", listingId,
  }).catch((e) => { req.log.error({ err: e }, "[boost/confirm] notification insert failed"); });

  res.json({ success: true, pendingReview: true, boost: updatedBoost, expiresAt: boost.expiresAt.toISOString() });
});

/**
 * Random boost-ad video. Returned to a marketplace visitor after they have
 * been browsing for ~10s; the client renders it as a brief autoplay overlay.
 *
 * Selection rules (same eligibility for merchant and admin creators):
 *  - Listing is currently boosted with playable video or image creative.
 *  - Start/expiry windows, moderation, and lifecycle gates.
 *  - Country scope from resolveViewerScope (?country= / allCountries= for admin preview).
 *  - Advantage+ = country-wide (ignore stale department/city pins).
 *  - Custom targeting = department/city match for regular customers.
 *  - Viewer never sees their own listings.
 *
 * Picks randomly; retries once if the chosen creative URL cannot be resolved.
 */
router.get("/boost/random-video", optionalAuth, async (req, res): Promise<void> => {
  const requestedCountry = typeof req.query.country === "string" ? req.query.country.trim() : "";
  const forceAllCountries = ["1", "true", "yes"].includes(
    String(req.query.allCountries ?? "").trim().toLowerCase(),
  );
  // Optional regional preview (when admin UI supports dept/commune pickers).
  const previewState =
    typeof req.query.state === "string" ? req.query.state.trim() : "";
  const previewCity =
    typeof req.query.city === "string" ? req.query.city.trim() : "";

  const role = getRole(req.user);
  const isSuperAdmin = role === "superadmin";
  const isAdmin = hasRole(req.user, "admin") && !isSuperAdmin;
  const isGlobalCountryAdmin = isAdmin && !!req.user && hasGlobalCountryAdminScope(req.user);
  const scope = resolveInterstitialViewerScope({
    requestedCountry,
    forceAllCountries,
    cfIpCountry: String(req.headers["cf-ipcountry"] ?? ""),
    user: req.user
      ? {
          country: req.user.country,
          state: req.user.state,
          location: req.user.location,
          isSuperAdmin: !!req.user.isSuperAdmin,
          isAdmin: !!req.user.isAdmin,
          role,
        }
      : null,
    assignedAdminCountries: isAdmin && req.user ? getAdminScopeCountries(req.user) : [],
    isGlobalCountryAdmin,
  });
  const allowedCountries = scope.visibleCountries;
  const skipCountryFilter = scope.globalCountryAccess;
  const isAdminViewer = scope.isAdminViewer;
  // Admin country preview must not use the admin's registered home geo.
  // Regional filters apply for regular customers, or when preview state/city is set.
  const viewerState = isAdminViewer
    ? (previewState || null)
    : (previewState || scope.state || null);
  const viewerCity = isAdminViewer
    ? (previewCity || null)
    : (previewCity || scope.city || null);
  const applyRegionalFilters = !isAdminViewer || !!previewState || !!previewCity;
  const viewerId = req.userId ?? -1;
  const viewerLatRaw = parseFloat(String(req.query.lat ?? ""));
  const viewerLngRaw = parseFloat(String(req.query.lng ?? ""));
  const viewerLat = Number.isFinite(viewerLatRaw) ? viewerLatRaw : null;
  const viewerLng = Number.isFinite(viewerLngRaw) ? viewerLngRaw : null;
  const gpsAllowedRaw = String(req.query.gpsAllowed ?? req.query.gps ?? "").trim().toLowerCase();
  const gpsAllowed =
    gpsAllowedRaw === ""
      ? viewerLat != null && viewerLng != null
      : ["1", "true", "yes"].includes(gpsAllowedRaw);
  const accuracyMRaw = parseFloat(String(req.query.accuracyM ?? req.query.accuracy ?? ""));
  const capturedAtRaw = parseFloat(String(req.query.capturedAt ?? ""));
  const viewerCountry =
    (allowedCountries.length === 1 ? allowedCountries[0] : null) ||
    req.user?.country ||
    null;
  // Never use stored profile lat/lng as a live GPS proof — only explicit request telemetry.
  const viewerGps = buildBoostGpsFix({
    allowed: gpsAllowed,
    lat: viewerLat,
    lng: viewerLng,
    accuracyM: Number.isFinite(accuracyMRaw) ? accuracyMRaw : null,
    capturedAt: Number.isFinite(capturedAtRaw) ? capturedAtRaw : Date.now(),
    countryHint: viewerCountry,
  });

  const now = new Date();
  const excludeRaw = String(req.query.exclude ?? "");
  const excludeIds = excludeRaw
    .split(",")
    .map((s) => parseInt(s, 10))
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(0, 20);
  // Flexa Music ad breaks require a playable video with audio — never image-only.
  const requireAudio = ["1", "true", "yes"].includes(
    String(req.query.requireAudio ?? req.query.videoOnly ?? "").trim().toLowerCase(),
  );
  if (requireAudio && req.query.requireAudio != null && !musicEnabled()) return musicUnavailable(res);

  // Hard-exclude is only for dead-creative retries (extraExclude). Client
  // `exclude` is a soft preference: never-seen first, then least-recently shown.
  // Creator role (Seller / Admin / Super Admin) must not affect ranking.
  const buildConds = (extraExclude: number[] = []) => {
    const excluded = [...extraExclude];
    return [
      eq(listingsTable.isBoosted, true),
      or(
        and(eq(listingsTable.status, "available"), sql`(${listingsTable.stockQuantity} IS NULL OR ${listingsTable.stockQuantity} > 0)`),
        and(eq(listingsTable.status, "hidden"), eq(listingsTable.price, 0)),
      ),
      sql`EXISTS (
        SELECT 1 FROM boosts campaign WHERE campaign.listing_id = ${listingsTable.id}
          AND campaign.payment_status = 'paid' AND campaign.expires_at > NOW()
          AND (campaign.starts_at IS NULL OR campaign.starts_at <= NOW())
          AND coalesce(campaign.campaign_status, 'pending') NOT IN ('paused', 'cancelled', 'completed', 'draft')
      )`,
      eq(listingsTable.moderationStatus, "approved"),
      sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('draft', 'suspended', 'archived', 'rejected')`,
      sql`NOT EXISTS (
        SELECT 1 FROM media_reviews mr
        WHERE mr.asset_url = ${listingsTable.boostVideoUrl}
          AND (mr.status = 'rejected' OR (mr.scope = 'boost_video' AND mr.status <> 'approved'))
      )`,
      ...(requireAudio
        ? [
            isNotNull(listingsTable.boostVideoUrl) as any,
            sql`coalesce(${listingsTable.boostAdFormat}, 'video') <> 'image'`,
          ]
        : [or(isNotNull(listingsTable.boostVideoUrl), isNotNull(listingsTable.boostImageUrl)) as any]),
      gt(listingsTable.boostExpiresAt, now),
      sql`(${listingsTable.boostStartAt} IS NULL OR ${listingsTable.boostStartAt} <= ${now.toISOString()})`,
      ne(listingsTable.sellerId, viewerId),
      ...(excluded.length > 0
        ? [sql`${listingsTable.id} NOT IN (${sql.join(excluded.map((id) => sql`${id}`), sql`, `)})`]
        : []),
      ...(req.userId ? [sql`NOT EXISTS (
        SELECT 1 FROM user_blocks ub
        WHERE (ub.blocker_id = ${req.userId} AND ub.blocked_id = ${listingsTable.sellerId})
           OR (ub.blocked_id = ${req.userId} AND ub.blocker_id = ${listingsTable.sellerId})
      )`] : []),
      // Country gate — browsing country ∩ campaign target countries.
      // - Audience null/empty/ALL → listing.country must match (ALL is never cross-border).
      // - Explicit multi-country audience (comma/pipe) → eligible in each listed country.
      // Guests get CF/browsing country via resolveInterstitialViewerScope.
      ...(skipCountryFilter ? [] : [
        allowedCountries.length > 0 && !allowedCountries.includes("__denied__")
          ? sql`(
              (
                (
                  ${listingsTable.boostAudienceCountry} IS NULL
                  OR btrim(${listingsTable.boostAudienceCountry}) = ''
                  OR upper(btrim(${listingsTable.boostAudienceCountry})) = 'ALL'
                )
                AND lower(${listingsTable.country}) in (${sql.join(
                  allowedCountries.map(c => sql`${c.toLowerCase()}`),
                  sql`, `,
                )})
              )
              OR (
                ${listingsTable.boostAudienceCountry} IS NOT NULL
                AND btrim(${listingsTable.boostAudienceCountry}) <> ''
                AND upper(btrim(${listingsTable.boostAudienceCountry})) <> 'ALL'
                AND (
                  lower(btrim(${listingsTable.boostAudienceCountry})) in (${sql.join(
                    allowedCountries.map(c => sql`${c.toLowerCase()}`),
                    sql`, `,
                  )})
                  OR EXISTS (
                    SELECT 1
                    FROM unnest(regexp_split_to_array(${listingsTable.boostAudienceCountry}, '[,|]')) AS audience_part
                    WHERE lower(btrim(audience_part)) = 'all'
                       OR lower(btrim(audience_part)) in (${sql.join(
                         allowedCountries.map(c => sql`${c.toLowerCase()}`),
                         sql`, `,
                       )})
                  )
                )
              )
            )`
          : sql`false`,
      ]),
      // Regional geo: only for Custom campaigns. Advantage+ / null type = country-wide
      // (also heals older merchant campaigns that were wrongly pinned to seller home).
      // Department + commune (city) targeting is respected when configured.
      ...(applyRegionalFilters && viewerState
        ? [sql`(
            coalesce(${listingsTable.boostAudienceType}, 'advantage_plus') <> 'custom'
            OR ${listingsTable.boostAudienceState} IS NULL
            OR lower(btrim(${listingsTable.boostAudienceState})) = ${viewerState.toLowerCase()}
            OR EXISTS (
              SELECT 1
              FROM unnest(string_to_array(${listingsTable.boostAudienceState}, ',')) AS s(val)
              WHERE lower(btrim(s.val)) = ${viewerState.toLowerCase()}
            )
          )`]
        : []),
      ...(applyRegionalFilters && viewerCity
        ? [sql`(
            coalesce(${listingsTable.boostAudienceType}, 'advantage_plus') <> 'custom'
            OR (
              (lower(${listingsTable.boostAudienceCity}) = ${viewerCity.toLowerCase()})
              OR EXISTS (
                SELECT 1 FROM unnest(${listingsTable.boostAudienceCities}) AS target_city
                WHERE lower(target_city) = ${viewerCity.toLowerCase()}
              )
              OR (
                ${listingsTable.boostAudienceCity} IS NULL
                AND COALESCE(cardinality(${listingsTable.boostAudienceCities}), 0) = 0
              )
            )
          )`]
        : []),
    ];
  };

  // Soft-rank only when the client sent a non-empty exclude history.
  // Ordering by a bare SQL literal `0` + random() throws in production
  // (HTTP 500) and silently kills first-visit automatic boosts.
  const rotationPreferSql =
    excludeIds.length > 0
      ? sql`CASE ${sql.join(
          excludeIds.map(
            (id, i) =>
              // excludeIds are most-recent-first: newest gets the worst rank.
              sql`WHEN ${listingsTable.id} = ${id} THEN ${excludeIds.length - i}`,
          ),
          sql` `,
        )} ELSE 0 END`
      : null;

  try {
    const pickCandidates = async (extraExclude: number[] = [], limit = 24) => {
      // Soft-rank by viewer rotation history, then random. Pull a batch so we can
      // apply structured places / radius / polygon filters in application code.
      const base = db
        .select({
          id: listingsTable.id,
          title: listingsTable.title,
          price: listingsTable.price,
          images: listingsTable.images,
          boostVideoUrl: listingsTable.boostVideoUrl,
          boostImageUrl: listingsTable.boostImageUrl,
          boostAdFormat: listingsTable.boostAdFormat,
          boostAudienceType: listingsTable.boostAudienceType,
          boostAudienceCountry: listingsTable.boostAudienceCountry,
          boostAudienceState: listingsTable.boostAudienceState,
          boostAudienceCity: listingsTable.boostAudienceCity,
          boostAudienceCities: listingsTable.boostAudienceCities,
          boostAudienceInterests: listingsTable.boostAudienceInterests,
          boostAudienceRadiusKm: listingsTable.boostAudienceRadiusKm,
          sellerId: listingsTable.sellerId,
          sellerName: usersTable.name,
          boostCtaType: listingsTable.boostCtaType,
          boostExternalLink: listingsTable.boostExternalLink,
          boostWhatsappNumber: listingsTable.boostWhatsappNumber,
          boostCtaText: listingsTable.boostCtaText,
          status: listingsTable.status,
        })
        .from(listingsTable)
        .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
        .where(and(...buildConds(extraExclude)));

      const ordered = rotationPreferSql
        ? base.orderBy(rotationPreferSql, sql`random()`)
        : base.orderBy(sql`random()`);

      return ordered.limit(limit);
    };

    const geoFilter = <T extends {
      boostAudienceType: string | null;
      boostAudienceCountry?: string | null;
      boostAudienceState: string | null;
      boostAudienceCity: string | null;
      boostAudienceCities: string[] | null;
      boostAudienceInterests: string[] | null;
      boostAudienceRadiusKm: number | null;
    }>(rows: T[]): T[] => {
      if (!applyRegionalFilters) return rows;
      const decisionNow = Date.now();
      return rows.filter((row) =>
        isInterstitialEligibleForGeoPlaces({
          audienceType: row.boostAudienceType,
          boostAudienceCountry: row.boostAudienceCountry ?? viewerCountry,
          boostAudienceInterests: row.boostAudienceInterests,
          boostAudienceRadiusKm: row.boostAudienceRadiusKm,
          boostAudienceState: row.boostAudienceState,
          boostAudienceCity: row.boostAudienceCity,
          boostAudienceCities: row.boostAudienceCities,
          viewer: {
            country: viewerCountry,
            state: viewerState,
            city: viewerCity,
            lat: viewerLat,
            lng: viewerLng,
          },
          gps: viewerGps,
          now: decisionNow,
        }),
      );
    };

    const pickRow = async (extraExclude: number[] = []) => {
      const candidates = await pickCandidates(extraExclude);
      const eligible = geoFilter(candidates);
      return eligible[0] ?? null;
    };

    let row = await pickRow();
    if (!row) {
      res.set("Cache-Control", "no-store");
      res.json({ listing: null });
      return;
    }

    res.set("Cache-Control", "no-store");
    let resolvedBoostVideoUrl = await resolveBoostVideoUrl(row.boostVideoUrl);
    let adFormat =
      row.boostAdFormat === "image" || (!resolvedBoostVideoUrl && row.boostImageUrl)
        ? "image"
        : "video";

    // Creative URL dead → try one more eligible ad instead of returning empty.
    if (adFormat === "video" && !resolvedBoostVideoUrl) {
      const retry = await pickRow([row.id]);
      if (!retry) {
        res.json({ listing: null });
        return;
      }
      row = retry;
      resolvedBoostVideoUrl = await resolveBoostVideoUrl(row.boostVideoUrl);
      adFormat =
        row.boostAdFormat === "image" || (!resolvedBoostVideoUrl && row.boostImageUrl)
          ? "image"
          : "video";
      if (adFormat === "video" && !resolvedBoostVideoUrl) {
        res.json({ listing: null });
        return;
      }
    }

    // Music playback path: never return image-only creatives.
    if (requireAudio && (adFormat !== "video" || !resolvedBoostVideoUrl)) {
      res.json({ listing: null });
      return;
    }

    res.json({
      listing: {
        id: row.id,
        title: row.title,
        price: row.price,
        thumbnail: row.boostImageUrl || row.images?.[0] || videoThumbnailPath(resolvedBoostVideoUrl),
        boostVideoUrl: resolvedBoostVideoUrl,
        boostImageUrl: row.boostImageUrl ?? null,
        adFormat,
        sellerName: row.sellerName,
        sellerId: row.sellerId,
        boostCtaType: row.boostCtaType ?? null,
        boostExternalLink: row.boostExternalLink ?? null,
        boostWhatsappNumber: row.boostWhatsappNumber ?? null,
        boostCtaText: row.boostCtaText ?? null,
        status: row.status,
        isVideoOnly: row.status === "hidden",
      },
    });
  } catch (err) {
    // Soft-fail: never 500 the interstitial path — Layout silently drops !ok.
    req.log?.error?.({ err }, "boost/random-video failed");
    logger.error({ err }, "boost/random-video failed");
    res.set("Cache-Control", "no-store");
    res.status(200).json({ listing: null });
  }
});

/**
 * POST /api/boost/video-only
 * Creates a ghost listing (status=hidden, price=0) with a promo video and
 * optional CTA, then boosts it instantly from the wallet.
 * Returns 402 with INSUFFICIENT_WALLET code + listingId if funds are low.
 */
router.post("/boost/video-only", requireAuth, requireNotRestricted, requireCardNotBlocked, async (req, res): Promise<void> => {
  if (!webBoostCheckout(req)) {
    res.status(403).json({ code: "BOOST_UNAVAILABLE", error: "Paid boosts are unavailable in this app." });
    return;
  }
  const isAdmin = !!req.user?.isSuperAdmin;

  // Regular users must have a country on their profile.
  // Admins/super-admins may omit it; audienceCountry or "Haiti" is used instead.
  if (!isAdmin && !req.user?.country) {
    res.status(400).json({ error: "Complete your profile country before boosting" });
    return;
  }

  const rawVideo = req.body?.videoUrl;
  const videoPath = typeof rawVideo === "string" ? rawVideo.trim() : "";
  const videoUrl = verifyAndCanonicalizeBoostVideoUrl(videoPath, req.userId!);
  if (!videoUrl) {
    res.status(400).json({ error: "Video must be a completed normalized Boost upload." });
    return;
  }

  const VALID_CTA = ["link", "whatsapp", "none"] as const;
  type CtaType = typeof VALID_CTA[number];
  const rawCta = req.body.ctaType as string | undefined;
  const ctaType: CtaType = VALID_CTA.includes(rawCta as CtaType) ? (rawCta as CtaType) : "none";

  const externalLink = typeof req.body.externalLink === "string" ? req.body.externalLink.trim().slice(0, 500) || null : null;
  const whatsappNumber = typeof req.body.whatsappNumber === "string" ? req.body.whatsappNumber.trim().slice(0, 50) || null : null;
  const ctaText = typeof req.body.ctaText === "string" ? req.body.ctaText.trim().slice(0, 100) || null : null;

  const rawCountry = isAdmin
    ? ((typeof req.body.audienceCountry === "string" && req.body.audienceCountry.trim()) ? req.body.audienceCountry.trim() : (req.user?.country ?? "Haiti"))
    : req.user!.country!;
  // Super-admins may target ALL countries globally.
  const isAllCountries = !!(req.user?.isSuperAdmin) && rawCountry === "ALL";
  const country = rawCountry;
  const state = (!isAllCountries && country === "Haiti") ? (req.user!.state ?? "Ouest") : null;
  const city  = (!isAllCountries && typeof req.body.audienceCity === "string" && req.body.audienceCity.trim())
    ? req.body.audienceCity.trim()
    : (!isAllCountries ? (req.user!.location ?? null) : null);
  const gender = ["all", "male", "female"].includes(req.body.audienceGender) ? req.body.audienceGender : "all";
  const ageMin = Number.isFinite(Number(req.body.audienceAgeMin)) ? Math.max(13, Math.min(79, Number(req.body.audienceAgeMin))) : 18;
  const ageMax = Number.isFinite(Number(req.body.audienceAgeMax)) ? Math.max(ageMin + 1, Math.min(80, Number(req.body.audienceAgeMax))) : 65;
  const plan: Plan = "7day";
  const planMeta = PLAN_META[plan];
  const rawBudget = req.body.budget;
  const budgetCheck = validateBudget(rawBudget ?? planMeta.basePrice, plan);
  if (!budgetCheck.ok) { res.status(400).json({ error: "Invalid budget" }); return; }
  const budget = budgetCheck.budget;
  const dailyBudget = dailyBudgetFromTotal(budget, plan);
  const expiresAt = new Date(Date.now() + planMeta.days * 24 * 60 * 60 * 1000);
  let reach = 0;
  try {
    reach = (await countEligibleAudienceUsers(db, usersTable, {
      country, state, city, audienceType: "advantage_plus", ageMin, ageMax, gender, objective: "auto",
    })).eligibleUsers;
  } catch (err) {
    logger.warn({ err }, "boost/video-only audience count failed");
  }
  if (budgetCheck.ok && budgetCheck.largeBudget) {
    logger.warn({ userId: req.userId, budget, threshold: LARGE_BOOST_BUDGET_USD }, "Large video-only booster budget");
  }

  // Create ghost listing (status=hidden so it won't appear in browse).
  // Ghost listing must have a real country (not "ALL") for DB constraints.
  const listingCountry = isAllCountries ? (req.user?.country ?? "Haiti") : country;
  const [listing] = await db.insert(listingsTable).values({
    title: ctaText?.slice(0, 80) || "Video Promo",
    description: "Video promotion boost",
    price: 0,
    categoryId: 1,
    condition: "new",
    location: listingCountry,
    country: listingCountry,
    images: [],
    status: "hidden",
    sellerId: req.userId!,
    boostVideoUrl: videoUrl,
    boostCtaType: ctaType === "none" ? null : ctaType,
    boostExternalLink: externalLink,
    boostWhatsappNumber: whatsappNumber,
    boostCtaText: ctaText,
  }).returning();
  await enqueueBoostVideo(req.userId!, listing.id, videoUrl);

  // Create boost record — store campaign video on the boost so two campaigns
  // on the same listing can keep different creatives.
  const [boost] = await db.insert(boostsTable).values({
    listingId: listing.id,
    userId: req.userId!,
    plan,
    price: budget,
    budget,
    dailyBudget,
    durationDays: planMeta.days,
    estimatedReach: reach,
    audienceType: "advantage_plus",
    audienceName: null,
    audienceCountry: country,
    audienceState: state,
    audienceCity: city,
    audienceCities: city ? [city] : null,
    audienceNeighborhood: null,
    audienceRadiusKm: null,
    audienceAgeMin: ageMin,
    audienceAgeMax: ageMax,
    audienceGender: gender,
    objective: "auto",
    paymentMethod: "wallet",
    paymentStatus: "pending",
    expiresAt,
    videoUrl,
  }).returning();

  // Attempt wallet deduction (promo-first, then real balance)
  const paymentRef = `WBOOST-${boost.id}-${Date.now()}`;
  let result;
  try {
    result = await deductWalletHybrid(req.userId!, budget, `Video-only boost #${listing.id}`, "boost_debit", req.userId!, async (tx) => {
      await lockBoostListing(tx, listing.id, req.userId!);
      await tx.update(boostsTable).set({ paymentStatus: "paid", paymentRef }).where(eq(boostsTable.id, boost.id));
      await tx.update(listingsTable).set({
        isBoosted: true,
        boostStartAt: new Date(),
        boostExpiresAt: expiresAt,
        boostAudienceCountry: country,
        boostAudienceState: state,
        boostAudienceCities: city ? [city] : null,
        boostAudienceCity: city,
        boostAudienceAgeMin: ageMin,
        boostAudienceAgeMax: ageMax,
        boostAudienceGender: gender,
        boostAudienceObjective: "auto",
        boostAudienceType: "advantage_plus",
        boostDailyBudget: dailyBudget,
      }).where(eq(listingsTable.id, listing.id));
    });
  } catch (err) {

    if (err instanceof CampaignConflict) { res.status(409).json({ error: err.message }); return; }
    throw err;
  }

  if (!result.ok) {
    const total = result.promoBalance + result.realBalance;
    res.status(402).json({
      error: "Balans pa ase (promo + reyèl)",
      code: "INSUFFICIENT_WALLET",
      listingId: listing.id,
      promoBalance: parseFloat(result.promoBalance.toFixed(2)),
      realBalance: parseFloat(result.realBalance.toFixed(2)),
      totalBalance: parseFloat(total.toFixed(2)),
      requiredUsd: parseFloat(budget.toFixed(2)),
      shortfallUsd: parseFloat((budget - total).toFixed(2)),
    });
    return;
  }

  await db.insert(notificationsTable).values({
    userId: req.userId!, actorId: req.userId!, type: "boost_approved", listingId: listing.id,
  }).catch(() => {});

  res.json({
    listingId: listing.id,
    boostId: boost.id,
    activated: true,
    plan,
    price: budget,
    expiresAt: expiresAt.toISOString(),
    promoUsed: result.promoUsed,
    realUsed: result.realUsed,
  });
});

/**
 * POST /api/listings/:id/boost/stripe-checkout
 * Creates a Stripe Checkout Session for a pending card-payment boost.
 * The user is redirected to Stripe's hosted page; on success Stripe fires
 * the checkout.session.completed webhook which auto-activates the boost.
 */
router.post("/listings/:id/boost/stripe-checkout", requireAuth, requireCardNotBlocked, async (req, res): Promise<void> => {
  if (!webBoostCheckout(req)) {
    res.status(403).json({ code: "BOOST_UNAVAILABLE", error: "Paid boosts are unavailable in this app." });
    return;
  }
  const listingId = parseInt(String(req.params.id), 10);
  const boostId   = parseInt(String(req.body.boostId ?? "0"), 10);
  if (!boostId) { res.status(400).json({ error: "boostId required" }); return; }

  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }

  if (listing.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const [boost] = await db.select().from(boostsTable).where(
    and(eq(boostsTable.id, boostId), eq(boostsTable.listingId, listingId))
  );
  if (!boost) { res.status(404).json({ error: "Boost not found" }); return; }
  if (boost.paymentStatus !== "pending") {
    res.status(400).json({ error: `Boost is already ${boost.paymentStatus}` }); return;
  }

  try {
    const stripe = await getStripeClient();
    const amountCents = Math.round((boost.price ?? 0) * 100);
    if (amountCents < 50) { res.status(400).json({ error: "Amount too small for card payment (min $0.50)" }); return; }

    const planDays = boost.plan.includes("7") ? 7 : boost.plan.includes("3") ? 3 : 1;

    const [boostBuyer] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
    const { getOrCreateStripeCustomer } = await import("../lib/stripeCustomer");
    const { modernCheckoutSessionExtras } = await import("../lib/stripePaymentCapabilities");
    const customerId = boostBuyer
      ? await getOrCreateStripeCustomer(stripe, {
        id: boostBuyer.id,
        email: boostBuyer.email,
        name: boostBuyer.name,
        stripeCustomerId: boostBuyer.stripeCustomerId,
      })
      : undefined;
    const modern = customerId
      ? modernCheckoutSessionExtras({ customerId, allowSaveCard: true })
      : { payment_method_types: ["card", "link"] as ("card" | "link")[] };

    const session = await stripe.checkout.sessions.create({
      ...modern,
      mode: "payment",
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: amountCents,
          product_data: {
            name: `Boost: ${(listing.title ?? "Listing").slice(0, 100)}`,
            description: `${planDays}-day promoted listing boost on FLEXA MARKET`,
          },
        },
      }],
      success_url: `${BOOST_BASE_URL}/boost/${listingId}?boost_success=1&session_id={CHECKOUT_SESSION_ID}&return_app=1`,
      cancel_url:  `${BOOST_BASE_URL}/boost/${listingId}?return_app=1`,
      metadata: {
        type:        "boost",
        boostId:     String(boost.id),
        listingId:   String(listingId),
        buyerUserId: String(req.userId),
      },
    }, {
      idempotencyKey: `boost-checkout-${boost.id}-${amountCents}`,
    });

    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    logger.error({ err }, "boost/stripe-checkout error");
    res.status(500).json({ error: "Failed to create Stripe checkout session" });
  }
});

router.get("/listings/:id/boosts", requireAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.id), 10);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  if (listing.sellerId !== req.userId) { res.status(403).json({ error: "Forbidden" }); return; }

  const boosts = await db.select().from(boostsTable)
    .where(eq(boostsTable.listingId, listingId))
    .orderBy(desc(boostsTable.createdAt));

  res.json(boosts.map(b => ({
    ...b,
    expiresAt: b.expiresAt.toISOString(),
    createdAt: b.createdAt.toISOString(),
  })));
});

/**
 * GET /api/boost/my-active
 * Returns the authenticated seller's current and expired product and video boosts.
 * Expired videos are owner-only here; public feeds still require an active boost.
 */
router.get("/boost/my-active", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const now = new Date();

  const rows = await db
    .select({
      listingId: listingsTable.id,
      title: listingsTable.title,
      price: listingsTable.price,
      images: listingsTable.images,
      boostVideoUrl: listingsTable.boostVideoUrl,
      boostImageUrl: listingsTable.boostImageUrl,
      boostStartAt: listingsTable.boostStartAt,
      boostExpiresAt: listingsTable.boostExpiresAt,
      viewCount: listingsTable.viewCount,
      impressions: boostsTable.impressions,
      clicks: boostsTable.clicks,
      boostId: boostsTable.id,
      plan: boostsTable.plan,
      budget: boostsTable.budget,
      dailyBudget: boostsTable.dailyBudget,
      durationDays: boostsTable.durationDays,
    })
    .from(boostsTable)
    .innerJoin(
      listingsTable,
      eq(listingsTable.id, boostsTable.listingId),
    )
    .where(
      and(
        eq(boostsTable.userId, userId),
        eq(boostsTable.paymentStatus, "paid"),
        eq(listingsTable.sellerId, userId),
      ),
    )
    .orderBy(desc(boostsTable.createdAt));

  // Renewal creates a newer boost row for the same listing. Return only the
  // newest paid record so the owner never sees duplicate video cards.
  const seenListingIds = new Set<number>();
  const ownerRows = rows.filter(row => {
    if (seenListingIds.has(row.listingId)) return false;
    seenListingIds.add(row.listingId);
    return true;
  });

  // Delivery pacing uses ~200 impressions per $1 of budget.
  const boostVideoUrls = await Promise.all(
    ownerRows.map((r) => resolveBoostVideoUrl(r.boostVideoUrl, { bypassPublicGate: true })),
  );
  const boosts = ownerRows.map((r, i) => {
    const budget = Number(r.budget ?? 0);
    const impressions = r.impressions ?? 0;
    const estimatedSpentUsd = Math.min(
      budget,
      Math.round((impressions / IMPRESSIONS_PER_USD) * 100) / 100,
    );
    const remainingBudgetUsd = Math.max(0, Math.round((budget - estimatedSpentUsd) * 100) / 100);
    return {
      listingId: r.listingId,
      title: r.title,
      price: r.price,
      thumbnail: r.boostImageUrl || r.images?.[0] || videoThumbnailPath(r.boostVideoUrl),
      boostVideoUrl: boostVideoUrls[i],
      boostStartAt: r.boostStartAt?.toISOString() ?? null,
      boostExpiresAt: r.boostExpiresAt?.toISOString() ?? null,
      viewCount: r.viewCount,
      impressions,
      clicks: r.clicks ?? 0,
      boostId: r.boostId,
      plan: r.plan,
      budget,
      dailyBudget: r.dailyBudget ?? null,
      durationDays: r.durationDays ?? null,
      estimatedSpentUsd,
      remainingBudgetUsd,
      isExpired: !r.boostExpiresAt || r.boostExpiresAt <= now,
    };
  });
  res.json({ boosts });
});

/**
 * PATCH /api/boost/:boostId/video
 * Updates (or removes) the promo video URL on an existing active boost.
 * No new payment is required — the listing's boostVideoUrl column is patched
 * directly so the video appears (or disappears) in the live feed immediately.
 */
router.patch("/boost/:boostId/video", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const boostId = parseInt(String(req.params.boostId), 10);
  if (isNaN(boostId)) { res.status(400).json({ error: "Invalid boost id" }); return; }

  const [boost] = await db.select().from(boostsTable)
    .where(and(eq(boostsTable.id, boostId), eq(boostsTable.userId, userId)));
  if (!boost) { res.status(404).json({ error: "Boost not found" }); return; }
  if (boost.paymentStatus !== "paid") {
    res.status(400).json({ error: "Can only update video on a paid active boost" });
    return;
  }

  const rawVideo = req.body?.videoUrl;
  let videoUrl: string | null = null;
  if (typeof rawVideo === "string") {
    const v = rawVideo.trim();
    if (v.length > 0) {
      videoUrl = verifyAndCanonicalizeBoostVideoUrl(v, userId);
      if (!videoUrl) {
        res.status(400).json({ error: "Video must be a completed normalized Boost upload." });
        return;
      }
    }
  }

  if (boost.expiresAt <= new Date()) {
    res.status(400).json({ error: "Can only update video on a paid active boost" });
    return;
  }
  await enqueueBoostVideo(userId, boost.listingId, videoUrl);
  await db.transaction(async (tx) => {
    await tx.update(listingsTable)
      .set({ boostVideoUrl: videoUrl })
      .where(eq(listingsTable.id, boost.listingId));
    await tx.update(boostsTable)
      .set({ videoUrl })
      .where(eq(boostsTable.id, boost.id));
  });

  // Public clients only receive the URL once the exact version is approved.
  const publicUrl = videoUrl && (await isMediaPubliclyAllowed(videoUrl))
    ? await resolveBoostVideoUrl(videoUrl)
    : null;
  res.json({
    ok: true,
    boostVideoUrl: publicUrl,
    mediaReviewStatus: videoUrl ? "pending" : null,
  });
});

/**
 * POST /api/boost/:boostId/cancel
 * Stops the campaign. Only eligible non-store payments can receive a prorated wallet credit.
 */
router.post("/boost/:boostId/cancel", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const boostId = parseInt(String(req.params.boostId), 10);
  if (isNaN(boostId)) { res.status(400).json({ error: "Invalid boost id" }); return; }

  const [boost] = await db.select().from(boostsTable)
    .where(and(eq(boostsTable.id, boostId), eq(boostsTable.userId, userId)));
  if (!boost) { res.status(404).json({ error: "Boost not found" }); return; }
  if (boost.paymentStatus !== "paid") {
    res.status(400).json({ error: "Only active paid boosts can be cancelled" });
    return;
  }

  const [listing] = await db.select().from(listingsTable)
    .where(eq(listingsTable.id, boost.listingId));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }

  // Prorated refund: remaining time / total duration × budget
  const now = new Date();
  const startAt = listing.boostStartAt ?? boost.createdAt;
  const expiresAt = boost.expiresAt;
  const totalMs = expiresAt.getTime() - startAt.getTime();
  const remainingMs = Math.max(0, expiresAt.getTime() - now.getTime());
  const refundRatio = totalMs > 0 ? remainingMs / totalMs : 0;
  const budget = boost.budget ?? boost.price ?? 0;
  const refundUsd = cancellationCreditUsd(boost.paymentMethod, budget, refundRatio);

  let cancelled = false;
  await db.transaction(async (tx) => {
    // Atomic guard: only cancel if still 'paid' — prevents double-refund from
    // two concurrent cancel requests that both passed the outer status check.
    const [claimed] = await tx.update(boostsTable)
      .set({ paymentStatus: "cancelled", videoUrl: boost.videoUrl || listing.boostVideoUrl || null })
      .where(and(eq(boostsTable.id, boostId), eq(boostsTable.paymentStatus, "paid")))
      .returning({ id: boostsTable.id });

    if (!claimed) return; // already cancelled by a concurrent request — skip refund
    cancelled = true;

    // Clear ALL boost-related fields on the listing so no stale targeting remains
    await tx.update(listingsTable)
      .set({
        isBoosted: false,
        boostExpiresAt: null,
        boostStartAt: null,
        boostVideoUrl: null,
        boostAudienceCountry: null,
        boostAudienceCity: null,
        boostAudienceCities: null,
        boostAudienceState: null,
        boostAudienceNeighborhood: null,
        boostAudienceRadiusKm: null,
        boostAudienceAgeMin: null,
        boostAudienceAgeMax: null,
        boostAudienceGender: null,
        boostAudienceObjective: null,
        boostAudienceType: null,
        boostAudienceInterests: null,
        boostDailyBudget: null,
        boostDurationDays: null,
        boostCtaType: null,
        boostExternalLink: null,
        boostWhatsappNumber: null,
        boostCtaText: null,
      })
      .where(eq(listingsTable.id, boost.listingId));

    // Credit refund to wallet if there is anything to refund
    if (refundUsd > 0) {
      await tx.update(promoWalletTable)
        .set({ balanceUsd: sql`${promoWalletTable.balanceUsd} + ${refundUsd}`, updatedAt: new Date() })
        .where(eq(promoWalletTable.userId, userId));

      await tx.insert(walletTransactionsTable).values({
        userId,
        type: "boost_refund",
        amountUsd: refundUsd,
        status: "completed",
        note: `Rembourseman boost anile — ${listing.title} (${boost.plan})`,
      });
    }

    // Notification
    await tx.insert(notificationsTable).values({
      userId,
      actorId: userId,
      type: "boost_cancelled",
      title: "Boost anile",
      message: refundUsd > 0
        ? `Boost ou a pou "${listing.title}" anile. $${refundUsd.toFixed(2)} retounen sou FM Wallet ou.`
        : isNativeStorePayment(boost.paymentMethod)
          ? `Boost ou a pou "${listing.title}" anile. Pou mande yon ranbousman, kontakte boutik kote w te fè acha a.`
          : `Boost ou a pou "${listing.title}" anile.`,
      data: JSON.stringify({ listingId: boost.listingId, refundUsd }),
      isRead: false,
    } as any);
  });

  if (!cancelled) {
    res.status(409).json({ error: "Boost deja anile" });
    return;
  }

  logger.info({ userId, boostId, refundUsd }, "Boost cancelled with prorated refund");
  res.json({ ok: true, refundUsd });
});

/**
 * Runs every 30 minutes. Finds all listings whose boost has expired
 * (boostExpiresAt < NOW()) and resets every boost-related column so the
 * listing no longer appears in the video feed, boosted-feed, or anywhere
 * isBoosted is checked.
 */
export async function runBoostExpiryJob(): Promise<void> {
  try {
    // Step 1: find which listings are about to be expired (capture before clearing)
    const expiring = await db
      .select({ id: listingsTable.id, sellerId: listingsTable.sellerId, title: listingsTable.title })
      .from(listingsTable)
      .where(and(eq(listingsTable.isBoosted, true), sql`${listingsTable.boostExpiresAt} < NOW()`, sql`NOT EXISTS (
        SELECT 1 FROM media_reviews mr
        WHERE mr.asset_url = ${listingsTable.boostVideoUrl} AND mr.scope = 'boost_video'
          AND mr.status IN ('pending', 'analyzing', 'verifying')
      )`));

    if (expiring.length === 0) return;

    // Step 2: disable public promotion and clear targeting data. Preserve the
    // video and dates so the owner can still preview and renew the same boost.
    const result = await db
      .update(listingsTable)
      .set({
        isBoosted: false,
        boostAudienceCountry: null,
        boostAudienceCity: null,
        boostAudienceCities: null,
        boostAudienceState: null,
        boostAudienceNeighborhood: null,
        boostAudienceRadiusKm: null,
        boostAudienceAgeMin: null,
        boostAudienceAgeMax: null,
        boostAudienceGender: null,
        boostAudienceObjective: null,
        boostAudienceType: null,
        boostAudienceInterests: null,
        boostDailyBudget: null,
        boostDurationDays: null,
        boostCtaType: null,
        boostExternalLink: null,
        boostWhatsappNumber: null,
        boostCtaText: null,
      })
      .where(and(eq(listingsTable.isBoosted, true), sql`${listingsTable.boostExpiresAt} < NOW()`, sql`NOT EXISTS (
        SELECT 1 FROM media_reviews mr
        WHERE mr.asset_url = ${listingsTable.boostVideoUrl} AND mr.scope = 'boost_video'
          AND mr.status IN ('pending', 'analyzing', 'verifying')
      )`));

    // Step 3: notify each seller that their boost expired
    if (expiring.length > 0) {
      await db.insert(notificationsTable).values(
        expiring.map(l => ({
          userId: l.sellerId,
          actorId: l.sellerId,
          type: "boost_expired" as const,
          title: "Boost ekspire",
          message: `Boost ou a pou "${l.title}" ekspire. Ranfòse lis ou a ankò pou plis vizibilite.`,
          data: JSON.stringify({ listingId: l.id }),
          isRead: false,
        }))
      ).catch(err => logger.error({ err }, "Boost expiry: failed to insert notifications"));
    }

    logger.info({ count: expiring.length, rows: (result as any).rowCount ?? "?" }, "Boost expiry job: expired boosts cleared");
  } catch (err) {
    logger.error({ err }, "Boost expiry job failed");
  }
}

/**
 * POST /api/boost/verify-stripe-payment
 *
 * Fallback activation for Stripe boost payments.
 * Called by the frontend when it returns to the success URL with ?session_id=...
 * This handles the case where the Stripe webhook has not fired yet or was missed.
 * Idempotent — safe to call multiple times for the same session.
 *
 * Body: { sessionId: string }
 * Response: { activated: boolean, message: string }
 */
router.post("/boost/verify-stripe-payment", requireAuth, async (req, res): Promise<void> => {
  const { sessionId, listingId: requestedListingId } = req.body as { sessionId?: string; listingId?: number };

  if (typeof sessionId !== "string" || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    res.status(400).json({ error: "Valid checkout sessionId is required" }); return;
  }
  if (requestedListingId !== undefined && (!Number.isSafeInteger(requestedListingId) || requestedListingId <= 0)) {
    res.status(400).json({ error: "Invalid listingId" }); return;
  }

  try {
    const stripe = await getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["payment_intent"] });
    if (session.metadata?.type !== "boost") {
      res.status(400).json({ error: "Session is not a boost payment" }); return;
    }
    const boostId = Number(session.metadata.boostId);
    const listingId = Number(session.metadata.listingId);
    if (!Number.isSafeInteger(boostId) || boostId <= 0 || !Number.isSafeInteger(listingId) || listingId <= 0) {
      res.status(400).json({ error: "Invalid Boost session metadata" }); return;
    }

    const [boost] = await db.select().from(boostsTable).where(eq(boostsTable.id, boostId));
    if (!boost) { res.status(404).json({ error: "Boost not found" }); return; }
    if (boost.userId !== req.userId || session.metadata.buyerUserId !== String(req.userId)) {
      res.status(403).json({ error: "Forbidden" }); return;
    }
    if (boost.listingId !== listingId || (requestedListingId !== undefined && requestedListingId !== listingId) || boost.paymentMethod !== "card") {
      res.status(400).json({ error: "Checkout does not belong to this listing Boost" }); return;
    }
    if (session.payment_status !== "paid") {
      res.json({ activated: false, message: "Payment not completed yet" }); return;
    }
    const payment = session.payment_intent;
    if (!payment || typeof payment === "string" || payment.status !== "succeeded" ||
        session.status !== "complete" || session.currency !== "usd" ||
        session.amount_total !== Math.round(boost.price * 100) ||
        payment.amount_received !== session.amount_total || payment.currency !== "usd") {
      res.status(409).json({ activated: false, error: "Payment verification mismatch" }); return;
    }
    if (boost.paymentStatus === "paid" && boost.paymentRef !== payment.id) {
      res.status(409).json({ activated: false, error: "Boost already paid by another transaction" }); return;
    }
    if (boost.paymentStatus !== "paid") {
      // Reuse the webhook handler, but never treat its return as proof of activation.
      await handleCheckoutCompleted(session);
    }

    const [current] = await db.select().from(boostsTable).where(eq(boostsTable.id, boostId));
    const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId));
    const days = current && VALID_PLANS.includes(current.plan as Plan) ? PLAN_META[current.plan as Plan].days : null;
    if (!current || current.paymentStatus !== "paid" || current.paymentRef !== payment.id ||
        !listing || listing.sellerId !== req.userId || !listing.isBoosted || !listing.boostExpiresAt ||
        listing.boostExpiresAt.getTime() !== current.expiresAt.getTime() ||
        listing.boostExpiresAt.getTime() <= Date.now() || days === null) {
      res.status(409).json({ activated: false, error: "Payment received but active Boost could not be confirmed" }); return;
    }
    res.json({ activated: true, boostId, listingId, plan: current.plan, durationDays: days, hasVideo: Boolean(current.videoUrl), message: "Boost activated successfully" });
  } catch (err: any) {
    logger.error({ err }, "boost/verify-stripe-payment error");
    res.status(500).json({ error: "Failed to verify payment" });
  }
});

export default router;
