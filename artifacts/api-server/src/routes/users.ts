import { Router } from "express";
import crypto from "node:crypto";
import { db, usersTable, followsTable, listingsTable, categoriesTable, reviewsTable, transactionsTable, notificationsTable } from "@workspace/db";
import { eq, and, desc, sql, or, isNull, gt } from "drizzle-orm";
import { requireAuth, optionalAuth } from "../middlewares/auth";
import { UpdateUserBody } from "@workspace/api-zod";
import { verifyPassword } from "../lib/auth";
import { sendEmail } from "../lib/email";
import { cleanListingImages, listingHasUsableImageSql } from "../lib/listingMedia";
import { publicListingNotQaSql, trimListingText } from "../lib/publicListingHygiene";
import {
  canonicalizeMarketplaceCountry,
  marketplaceCountrySqlCondition,
} from "../lib/marketplaceCountryEligibility";

// ── In-memory phone-change OTP store ─────────────────────────────────────────
// { userId → { code, phone, expiresAt } }
const phoneOtpStore = new Map<number, { code: string; phone: string; expiresAt: number }>();

function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

const router = Router();

function isProfileComplete(user: typeof usersTable.$inferSelect): boolean {
  return !!(user.name?.trim() && user.isPhoneVerified);
}

function formatUser(user: typeof usersTable.$inferSelect) {
  const { passwordHash: _, ...rest } = user;
  return { ...rest, profileCompleted: isProfileComplete(user) };
}

/**
 * Public-safe user shape: whitelist only fields safe for other users.
 * Never expose email, phone, IP, Stripe IDs, debt, DOB, or admin roles.
 * The viewer's own full profile is served only via /auth/me.
 */
function formatPublicUser(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id,
    name: user.name,
    avatar: user.avatar,
    bio: user.bio,
    country: user.country,
    location: user.location,
    state: user.state,
    neighborhood: user.neighborhood,
    rating: user.rating,
    reviewCount: user.reviewCount,
    isVerified: user.isVerified,
    isVerifiedEmployer: user.isVerifiedEmployer,
    followerCount: user.followerCount,
    followingCount: user.followingCount,
    listingCount: user.listingCount,
    subscriptionPlan: user.subscriptionPlan,
    createdAt: user.createdAt,
    lastSeenAt: user.lastSeenAt,
    isAdmin: false,
    isSuperAdmin: false,
    role: "user",
    profileCompleted: isProfileComplete(user),
  };
}

function formatListing(listing: typeof listingsTable.$inferSelect, seller: typeof usersTable.$inferSelect, catName: string, catSlug: string) {
  return {
    id: listing.id,
    title: trimListingText(listing.title),
    description: listing.description,
    price: listing.price,
    category: catName,
    categorySlug: catSlug,
    condition: listing.condition,
    location: listing.location,
    images: cleanListingImages(listing.images),
    status: listing.status,
    isBoosted: listing.isBoosted,
    boostExpiresAt: listing.boostExpiresAt?.toISOString() ?? null,
    viewCount: listing.viewCount,
    favoriteCount: listing.favoriteCount,
    sellerId: listing.sellerId,
    sellerName: seller.name,
    sellerAvatar: seller.avatar ?? null,
    sellerRating: seller.rating,
    sellerIsVerified: seller.isVerified,
    createdAt: listing.createdAt.toISOString(),
  };
}

/**
 * Own profile alias. Must be registered before `/users/:id` so `"me"` is not
 * parsed as a numeric id (NaN → DB 500). Full private fields stay on `/auth/me`;
 * this returns the same public-safe shape used for other profile cards plus
 * follow/sales stats for the signed-in user.
 */
router.get("/users/me", requireAuth, async (req, res): Promise<void> => {
  const id = req.userId!;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  const [salesRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(transactionsTable)
    .where(and(eq(transactionsTable.sellerUserId, id), eq(transactionsTable.paymentStatus, "completed")));
  const totalSales = salesRow?.total ?? 0;

  res.json({ ...formatPublicUser(user), isFollowing: false, totalSales, isOwner: true });
});

router.get("/users/:id", optionalAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  // Reject non-numeric ids so aliases like /users/me never hit parseInt→NaN→500.
  if (!/^\d+$/.test(String(rawId ?? ""))) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  const id = parseInt(rawId, 10);
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  let isFollowing = false;
  if (req.userId && req.userId !== id) {
    const [follow] = await db.select().from(followsTable)
      .where(and(eq(followsTable.followerId, req.userId), eq(followsTable.followingId, id)));
    isFollowing = !!follow;
  }

  const [salesRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(transactionsTable)
    .where(and(eq(transactionsTable.sellerUserId, id), eq(transactionsTable.paymentStatus, "completed")));
  const totalSales = salesRow?.total ?? 0;

  res.json({ ...formatPublicUser(user), isFollowing, totalSales });
});

/**
 * Returns the signed-in user's notification preferences. Kept on a
 * dedicated endpoint (rather than embedding in /auth/me) so the Settings
 * UI can refresh prefs cheaply without touching the whole user object.
 */
router.get("/users/me/preferences", requireAuth, async (req, res): Promise<void> => {
  const u = req.user!;
  res.json({
    notifyPush: u.notifyPush ?? true,
    notifyEmail: u.notifyEmail ?? true,
    notifySms: u.notifySms ?? true,
  });
});

/**
 * Update the signed-in user's notification preferences. Only the three
 * boolean flags are accepted; everything else in the body is ignored to
 * defeat mass-assignment of admin/role/etc fields.
 */
router.put("/users/me/preferences", requireAuth, async (req, res): Promise<void> => {
  const body = req.body as Record<string, unknown>;
  const updates: Record<string, boolean> = {};
  if (typeof body.notifyPush === "boolean") updates.notifyPush = body.notifyPush;
  if (typeof body.notifyEmail === "boolean") updates.notifyEmail = body.notifyEmail;
  if (typeof body.notifySms === "boolean") updates.notifySms = body.notifySms;
  if (Object.keys(updates).length === 0) { res.status(400).json({ error: "No valid preference fields provided" }); return; }
  const [updated] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.userId!)).returning();
  res.json({
    notifyPush: updated.notifyPush,
    notifyEmail: updated.notifyEmail,
    notifySms: updated.notifySms,
  });
});

/**
 * Delete the signed-in user's account. Because many tables (listings,
 * messages, transactions, reviews, etc.) reference users.id without
 * ON DELETE CASCADE, a true row delete would fail or orphan data —
 * so we anonymize instead: name/email/phone/avatar/bio are wiped, the
 * password hash is rotated to a random value (defeats session reuse if
 * the JWT is somehow replayed after revocation), and the account is
 * banned so listings disappear from public surfaces. Requires the user
 * to re-enter their password as a destructive-action confirmation.
 */
router.delete("/users/me", requireAuth, async (req, res): Promise<void> => {
  const password = typeof req.body?.password === "string" ? req.body.password : null;
  if (!password) { res.status(400).json({ error: "password is required" }); return; }
  const user = req.user!;
  if (!verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: "Password is incorrect" });
    return;
  }

  const placeholderEmail = `deleted_${user.id}_${Date.now()}@deleted.local`;
  const randomHash = `!deleted!${crypto.randomBytes(16).toString("hex")}`;
  // Preserve order/payment references, but remove personal content atomically.
  await db.transaction(async tx => {
    await tx.update(usersTable).set({
      name: "[Deleted Account]",
      username: null,
      videoBio: null,
      dateOfBirth: null,
      gender: null,
      pickupSchedule: null,
      isVerified: false,
      isVerifiedEmployer: false,
      email: placeholderEmail,
      phone: null,
      isPhoneVerified: false,
      avatar: null,
      bio: null,
      country: null,
      location: null,
      state: null,
      neighborhood: null,
      latitude: null,
      longitude: null,
      isBanned: true,
      isAdmin: false,
      isSuperAdmin: false,
      role: "user",
      isFlagged: false,
      flagReason: null,
      deviceId: null,
      registrationIp: null,
      isTrusted: false,
      countryChangedAt: null,
      countryLockedBy: null,
      notifyPush: false,
      notifyEmail: false,
      notifySms: false,
      passwordHash: randomHash,
      tokenInvalidatedAt: new Date(),
    }).where(eq(usersTable.id, user.id));
    await tx.update(listingsTable).set({
      status: "deleted", lifecycleStatus: "archived", autoApproveAt: null,
      title: "[Deleted]", description: "", location: "", city: null, state: null,
      country: null, neighborhood: null, latitude: null, longitude: null,
      images: [], listingVideoUrl: null, boostVideoUrl: null, boostImageUrl: null,
      isFeatured: false, isBoosted: false, boostWhatsappNumber: null,
      boostExternalLink: null, boostCtaText: null, appealNote: null,
    }).where(eq(listingsTable.sellerId, user.id));
    await tx.execute(sql`UPDATE boosts SET video_url = NULL, ad_title = NULL, ad_description = NULL,
      campaign_status = CASE WHEN campaign_status IN ('draft','pending','active') THEN 'cancelled' ELSE campaign_status END
      WHERE user_id = ${user.id}`);
    await tx.execute(sql`UPDATE messages SET is_deleted = true, deleted_at = now(), content = '',
      image_url = NULL, media_url = NULL, media_duration = NULL, client_message_id = NULL
      WHERE sender_id = ${user.id}`);
    await tx.execute(sql`DELETE FROM message_translations t USING messages m
      WHERE t.message_id = m.id AND m.sender_id = ${user.id}`);
    await tx.execute(sql`UPDATE conversations SET last_message = NULL
      WHERE (buyer_id = ${user.id} OR seller_id = ${user.id}) AND
        (SELECT sender_id FROM messages WHERE conversation_id = conversations.id
         ORDER BY created_at DESC, id DESC LIMIT 1) = ${user.id}`);
    await tx.delete(notificationsTable).where(eq(notificationsTable.userId, user.id));
    await tx.update(notificationsTable).set({ message: null }).where(eq(notificationsTable.actorId, user.id));
    await tx.execute(sql`UPDATE comments SET content = '', is_deleted = true WHERE user_id = ${user.id}`);
    await tx.update(reviewsTable).set({ comment: "" }).where(eq(reviewsTable.reviewerId, user.id));
    await tx.execute(sql`DELETE FROM expo_push_tokens WHERE user_id = ${user.id}`);
    await tx.execute(sql`DELETE FROM push_subscriptions WHERE user_id = ${user.id}`);
    await tx.execute(sql`DELETE FROM user_addresses WHERE user_id = ${user.id}`);
    await tx.execute(sql`DELETE FROM smart_scan_events WHERE user_id = ${user.id}`);
    await tx.execute(sql`DELETE FROM favorites WHERE user_id = ${user.id}`);
  });
  phoneOtpStore.delete(user.id);
  res.json({ message: "Account deleted" });
});

/**
 * Save the seller's pickup availability schedule.
 * Body: { schedule: Array<{day:0-6, openTime:"HH:MM", closeTime:"HH:MM"}> }
 * Pass an empty array to clear the schedule.
 */
router.patch("/users/me/pickup-schedule", requireAuth, async (req, res): Promise<void> => {
  const { schedule } = req.body as Record<string, unknown>;

  if (!Array.isArray(schedule)) {
    res.status(400).json({ error: "schedule must be an array" });
    return;
  }

  // Validate each slot: integer day 0-6, HH:MM times, closeTime > openTime, no duplicate days
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  const seenDays = new Set<number>();
  for (const slot of schedule) {
    if (
      typeof slot !== "object" ||
      slot === null ||
      !Number.isInteger((slot as any).day) ||
      (slot as any).day < 0 ||
      (slot as any).day > 6 ||
      !timeRe.test((slot as any).openTime) ||
      !timeRe.test((slot as any).closeTime)
    ) {
      res.status(400).json({ error: "Each slot must have day (0-6, integer), openTime and closeTime as HH:MM" });
      return;
    }
    const day = (slot as any).day as number;
    if (seenDays.has(day)) {
      res.status(400).json({ error: `Duplicate day: ${day}` });
      return;
    }
    seenDays.add(day);
    if ((slot as any).closeTime <= (slot as any).openTime) {
      res.status(400).json({ error: `closeTime must be after openTime for day ${day}` });
      return;
    }
  }

  const normalized = schedule.map((s: any) => ({
    day: s.day as number,
    openTime: s.openTime as string,
    closeTime: s.closeTime as string,
  })).sort((a, b) => a.day - b.day);

  const [updated] = await db
    .update(usersTable)
    .set({ pickupSchedule: normalized.length > 0 ? normalized : null })
    .where(eq(usersTable.id, req.userId!))
    .returning();

  res.json({ pickupSchedule: updated.pickupSchedule });
});

router.patch("/me/country", requireAuth, async (req, res): Promise<void> => {
  const { country } = req.body as Record<string, unknown>;
  if (typeof country !== "string" || !country.trim()) {
    res.status(400).json({ error: "country is required" }); return;
  }
  // Only allow setting country if it hasn't been set yet (first-time onboarding).
  // Existing users must go through the phone-verified change-country flow.
  const current = req.user!;
  if (current.country) {
    res.status(409).json({ error: "Country already set. Use the change-country flow." }); return;
  }
  const [updated] = await db.update(usersTable)
    .set({ country: country.trim() })
    .where(eq(usersTable.id, req.userId!))
    .returning();
  res.json(formatUser(updated));
});

router.patch("/me/location", requireAuth, async (req, res): Promise<void> => {
  const { latitude, longitude, state, neighborhood, location } = req.body as Record<string, unknown>;
  const updates: Record<string, unknown> = {};
  if (typeof latitude === "number" && typeof longitude === "number" &&
      latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180) {
    updates.latitude = latitude;
    updates.longitude = longitude;
  }
  if (typeof state === "string" && state.trim()) updates.state = state.trim().slice(0, 80);
  if (typeof neighborhood === "string" && neighborhood.trim()) updates.neighborhood = neighborhood.trim().slice(0, 80);
  if (typeof location === "string" && location.trim()) updates.location = location.trim().slice(0, 200);
  if (Object.keys(updates).length === 0) { res.status(400).json({ error: "No valid location fields provided" }); return; }
  const [user] = await db.update(usersTable).set(updates).where(eq(usersTable.id, req.userId!)).returning();
  res.json(formatUser(user));
});

// POST /api/users/me/phone-verify-request — confirm EXISTING phone via email OTP
// (fallback when SMS confirmation is not received)
async function handlePhoneVerifyRequest(req: any, res: any): Promise<void> {
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  if (user.isPhoneVerified) {
    res.json({ ok: true, alreadyVerified: true, maskedEmail: user.email ? user.email.replace(/(.{2}).+(@.+)/, "$1***$2") : null });
    return;
  }
  const phone = (typeof req.body?.phone === "string" && req.body.phone.trim().length >= 6)
    ? req.body.phone.trim()
    : (user.phone || "");
  if (!phone || phone.replace(/\D/g, "").length < 8) {
    res.status(400).json({ error: "Ajoute yon nimewo telefòn anvan ou verifye" }); return;
  }
  if (!user.email) { res.status(400).json({ error: "Pa gen email sou kont ou" }); return; }

  // Uniqueness — allow re-verify of own number
  const [existing] = await db.select({ id: usersTable.id }).from(usersTable)
    .where(eq(usersTable.phone, phone));
  if (existing && existing.id !== req.userId!) {
    res.status(409).json({ error: "Nimewo sa a deja itilize pa yon lòt kont" }); return;
  }

  const code = generateOtp();
  phoneOtpStore.set(req.userId!, { code, phone, expiresAt: Date.now() + 10 * 60 * 1000 });

  await sendEmail({
    to: user.email,
    subject: "Kòd konfimasyon telefòn ou — Flexa Market",
    text: `Kòd konfimasyon ou se: ${code}\n\nLi valid pou 10 minit. Pa pataje li ak pèsòn.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#f97316;margin:0 0 16px">📱 Konfime Nimewo Telefòn</h2>
      <p style="margin:0 0 12px;color:#374151">Kòd konfimasyon ou se:</p>
      <div style="background:#f3f4f6;border-radius:12px;padding:20px;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px;color:#111827;margin:0 0 16px">${code}</div>
      <p style="margin:0 0 8px;color:#6b7280;font-size:14px">Kòd sa a valid pou <strong>10 minit</strong>.</p>
      <p style="margin:0;color:#6b7280;font-size:13px">Si ou pa te mande sa, inore mesaj sa a.</p>
    </div>`,
  });

  res.json({
    ok: true,
    channel: "email",
    phone,
    maskedEmail: user.email.replace(/(.{2}).+(@.+)/, "$1***$2"),
  });
}

async function handlePhoneVerifyConfirm(req: any, res: any): Promise<void> {
  const { code } = req.body as { code?: string };
  if (!code?.trim()) { res.status(400).json({ error: "Kòd obligatwa" }); return; }

  const entry = phoneOtpStore.get(req.userId!);
  if (!entry) { res.status(400).json({ error: "Pa gen kòd annatant. Mande yon nouvo kòd." }); return; }
  if (Date.now() > entry.expiresAt) {
    phoneOtpStore.delete(req.userId!);
    res.status(400).json({ error: "Kòd ekspire — mande yon nouvo kòd" }); return;
  }
  if (entry.code !== code.trim()) { res.status(400).json({ error: "Kòd pa kòrèk" }); return; }

  phoneOtpStore.delete(req.userId!);
  const [user] = await db.update(usersTable)
    .set({ phone: entry.phone, isPhoneVerified: true })
    .where(eq(usersTable.id, req.userId!))
    .returning();
  res.json(formatUser(user));
}

router.post("/users/me/phone-verify-request", requireAuth, handlePhoneVerifyRequest);
router.post("/me/phone-verify-request", requireAuth, handlePhoneVerifyRequest);
router.post("/users/me/phone-verify-confirm", requireAuth, handlePhoneVerifyConfirm);
router.post("/me/phone-verify-confirm", requireAuth, handlePhoneVerifyConfirm);

async function handlePhoneChangeRequest(req: any, res: any): Promise<void> {
  const { phone } = req.body as { phone?: string };
  if (!phone?.trim() || phone.trim().length < 6) {
    res.status(400).json({ error: "Nimewo telefòn pa valid" }); return;
  }
  const normalizedPhone = phone.trim();

  // Check uniqueness — allow the user to re-verify their own number
  const [existing] = await db.select({ id: usersTable.id }).from(usersTable)
    .where(eq(usersTable.phone, normalizedPhone));
  if (existing && existing.id !== req.userId!) {
    res.status(409).json({ error: "Nimewo sa a deja itilize pa yon lòt kont" }); return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
  if (!user?.email) { res.status(400).json({ error: "Pa gen email sou kont ou" }); return; }

  const code = generateOtp();
  phoneOtpStore.set(req.userId!, { code, phone: normalizedPhone, expiresAt: Date.now() + 10 * 60 * 1000 });

  await sendEmail({
    to: user.email,
    subject: "Kòd konfirmasyon nimewo telefòn ou — Flexa Market",
    text: `Kòd konfirmasyon ou se: ${code}\n\nLi valid pou 10 minit. Pa pataje li ak pèsòn.`,
    html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
      <h2 style="color:#f97316;margin:0 0 16px">📱 Chanje Nimewo Telefòn</h2>
      <p style="margin:0 0 12px;color:#374151">Kòd konfirmasyon ou se:</p>
      <div style="background:#f3f4f6;border-radius:12px;padding:20px;text-align:center;font-size:32px;font-weight:bold;letter-spacing:8px;color:#111827;margin:0 0 16px">${code}</div>
      <p style="margin:0 0 8px;color:#6b7280;font-size:14px">Kòd sa a valid pou <strong>10 minit</strong>.</p>
      <p style="margin:0;color:#6b7280;font-size:13px">Si ou pa te mande chanjman sa a, inore mesaj sa a.</p>
    </div>`,
  });

  res.json({ ok: true, maskedEmail: user.email.replace(/(.{2}).+(@.+)/, "$1***$2") });
}

async function handlePhoneChangeConfirm(req: any, res: any): Promise<void> {
  const { code } = req.body as { code?: string };
  if (!code?.trim()) { res.status(400).json({ error: "Kòd obligatwa" }); return; }

  const entry = phoneOtpStore.get(req.userId!);
  if (!entry) { res.status(400).json({ error: "Pa gen kòd annatant. Mande yon nouvo kòd." }); return; }
  if (Date.now() > entry.expiresAt) {
    phoneOtpStore.delete(req.userId!);
    res.status(400).json({ error: "Kòd ekspire — mande yon nouvo kòd" }); return;
  }
  if (entry.code !== code.trim()) { res.status(400).json({ error: "Kòd pa kòrèk" }); return; }

  phoneOtpStore.delete(req.userId!);
  const [user] = await db.update(usersTable)
    .set({ phone: entry.phone, isPhoneVerified: true })
    .where(eq(usersTable.id, req.userId!))
    .returning();
  res.json(formatUser(user));
}

// POST /api/users/me/phone-change-request — send 6-digit OTP to user's email
router.post("/users/me/phone-change-request", requireAuth, handlePhoneChangeRequest);
router.post("/me/phone-change-request", requireAuth, handlePhoneChangeRequest); // legacy alias

// POST /api/users/me/phone-change-confirm — validate OTP, update phone
router.post("/users/me/phone-change-confirm", requireAuth, handlePhoneChangeConfirm);
router.post("/me/phone-change-confirm", requireAuth, handlePhoneChangeConfirm); // legacy alias

router.put("/users/:id", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  if (req.userId !== id) { res.status(403).json({ error: "Forbidden" }); return; }

  const parsed = UpdateUserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const patch = Object.fromEntries(
    Object.entries(parsed.data).filter(([, v]) => v !== undefined),
  );
  if (Object.keys(patch).length === 0) {
    res.status(400).json({ error: "No updatable fields provided (use name, phone, location, bio, avatar, dateOfBirth, gender)" });
    return;
  }

  try {
    const [existingUser] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
    if (!existingUser) { res.status(404).json({ error: "User not found" }); return; }
    if (typeof patch.phone === "string") {
      // Do not allow the generic profile update to bypass the OTP flow.
      if (patch.phone.trim() !== (existingUser.phone ?? "").trim()) {
        res.status(409).json({ error: "Use the phone change verification flow.", code: "PHONE_VERIFICATION_REQUIRED" });
        return;
      }
      delete patch.phone; // Old clients may send the existing number unchanged.
    }
    if (Object.keys(patch).length === 0) { res.json(formatUser(existingUser)); return; }
    const [user] = await db.update(usersTable).set(patch).where(eq(usersTable.id, id)).returning();
    if (!user) { res.status(404).json({ error: "User not found" }); return; }
    if (patch.avatar && patch.avatar !== existingUser?.avatar) {
      void import("../lib/mediaReviewService").then(({ enqueueMediaReview }) =>
        enqueueMediaReview({
          ownerId: id,
          scope: "profile_avatar",
          entityId: id,
          assetUrl: String(patch.avatar),
          mediaType: "image",
        }),
      ).catch(() => {});
    }
    res.json(formatUser(user));
  } catch (err) {
    req.log?.error?.({ err, id }, "PUT /users/:id failed");
    res.status(500).json({ error: "Internal server error" });
  }
});

async function respondWithUserListings(req: any, res: any, id: number): Promise<void> {
  const isOwner = req.userId === id;
  const isAdmin = req.user?.isAdmin || req.user?.isSuperAdmin;
  if (req.query?.includeListingVideo === "1") res.set("Cache-Control", "private, no-store");
  const conditions = [eq(listingsTable.sellerId, id)];
  conditions.push(listingHasUsableImageSql());
  if (req.userId && req.userId !== id) {
    conditions.push(sql`NOT EXISTS (
      SELECT 1 FROM user_blocks ub
      WHERE ub.blocker_id = ${req.userId} AND ub.blocked_id = ${id}
    )` as any);
  }
  if (!isOwner && !isAdmin) {
    // Public shop cards must open. Sold, removed, unapproved, and out-of-stock
    // rows currently 404 on GET /listings/:id and render as "unavailable".
    conditions.push(eq(listingsTable.status, "available"));
    conditions.push(eq(listingsTable.moderationStatus, "approved"));
    conditions.push(
      sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended', 'archived')`,
    );
    conditions.push(
      or(isNull(listingsTable.stockQuantity), gt(listingsTable.stockQuantity, 0)) as any,
    );
    conditions.push(publicListingNotQaSql() as any);
    // Prefer the shopper's selected storefront country (?country=), then profile.
    // Exact profile equality used to miss aliases (HT vs Haiti) and guests saw
    // every country, so tapping a card produced 403/404 on the product page.
    const requestedCountry = canonicalizeMarketplaceCountry(
      typeof req.query?.country === "string" ? req.query.country : "",
    );
    const profileCountry = canonicalizeMarketplaceCountry(req.user?.country);
    const shopCountry =
      requestedCountry && requestedCountry !== "__ALL__" && requestedCountry.toLowerCase() !== "all"
        ? requestedCountry
        : profileCountry;
    if (shopCountry && shopCountry !== "__ALL__" && shopCountry.toLowerCase() !== "all") {
      conditions.push(marketplaceCountrySqlCondition(listingsTable.country, shopCountry) as any);
    }
  }
  const rows = await db.select().from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .where(and(...conditions))
    .orderBy(desc(listingsTable.createdAt));
  const listings = rows.map(r => {
    const formatted = formatListing(r.listings, r.users!, r.categories?.name ?? "Other", r.categories?.slug ?? "other");
    // Moderation details are private seller/admin information. Do not expose
    // rejection notes in public listing cards.
    return isOwner || isAdmin
      ? {
          ...formatted,
          ...(isOwner && req.query?.includeListingVideo === "1"
            ? { listingVideoUrl: r.listings.listingVideoUrl ?? null }
            : {}),
          moderationStatus: r.listings.moderationStatus,
          moderationReason: r.listings.moderationReason ?? null,
          moderationSource: r.listings.moderationSource ?? null,
          moderatedAt: r.listings.moderatedAt?.toISOString() ?? null,
        }
      : formatted;
  });
  res.json(listings);
}

router.get("/users/me/listings", requireAuth, async (req, res): Promise<void> => {
  await respondWithUserListings(req, res, req.userId!);
});

router.get("/users/:id/listings", optionalAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  if (!/^\d+$/.test(String(rawId ?? ""))) {
    res.status(404).json({ error: "User not found" });
    return;
  }
  await respondWithUserListings(req, res, parseInt(rawId, 10));
});

router.get("/users/:id/reviews", async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(rawId, 10);
  const rows = await db.select().from(reviewsTable)
    .leftJoin(usersTable, eq(reviewsTable.reviewerId, usersTable.id))
    .where(eq(reviewsTable.sellerId, id))
    .orderBy(desc(reviewsTable.createdAt));
  const reviews = rows.map(r => ({
    id: r.reviews.id,
    reviewerId: r.reviews.reviewerId,
    reviewerName: r.users?.name ?? "Unknown",
    reviewerAvatar: r.users?.avatar ?? null,
    sellerId: r.reviews.sellerId,
    listingId: r.reviews.listingId ?? null,
    rating: r.reviews.rating,
    comment: r.reviews.comment,
    isVerifiedPurchase: r.reviews.isVerifiedPurchase,
    createdAt: r.reviews.createdAt.toISOString(),
  }));
  res.json(reviews);
});

router.post("/users/:id/follow", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const followingId = parseInt(rawId, 10);
  if (req.userId === followingId) { res.status(400).json({ error: "Cannot follow yourself" }); return; }

  const [inserted] = await db.insert(followsTable)
    .values({ followerId: req.userId!, followingId })
    .onConflictDoNothing({
      target: [followsTable.followerId, followsTable.followingId],
    })
    .returning({ id: followsTable.id });
  if (inserted) {
    await db.update(usersTable).set({ followerCount: sql`${usersTable.followerCount} + 1` }).where(eq(usersTable.id, followingId));
    await db.update(usersTable).set({ followingCount: sql`${usersTable.followingCount} + 1` }).where(eq(usersTable.id, req.userId!));
    await db.insert(notificationsTable).values({
      userId: followingId,
      actorId: req.userId!,
      type: "follow",
      isRead: false,
    }).catch(() => {});
  }
  res.json({ message: "Following" });
});

router.delete("/users/:id/follow", requireAuth, async (req, res): Promise<void> => {
  const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const followingId = parseInt(rawId, 10);

  const deleted = await db.delete(followsTable)
    .where(and(eq(followsTable.followerId, req.userId!), eq(followsTable.followingId, followingId)));
  if (deleted.rowCount && deleted.rowCount > 0) {
    await db.update(usersTable).set({ followerCount: sql`GREATEST(${usersTable.followerCount} - 1, 0)` }).where(eq(usersTable.id, followingId));
    await db.update(usersTable).set({ followingCount: sql`GREATEST(${usersTable.followingCount} - 1, 0)` }).where(eq(usersTable.id, req.userId!));
  }
  res.json({ message: "Unfollowed" });
});

export default router;
