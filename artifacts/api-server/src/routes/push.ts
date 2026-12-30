import { Router, type IRouter } from "express";
import { requireAuth, requireAdmin, requireRole } from "../middlewares/auth";
import { getVapidPublicKey, upsertSubscription, deleteSubscription, isAllowedPushEndpoint } from "../lib/push";
import { upsertExpoPushToken, deleteExpoPushToken, sendExpoPushToUser } from "../lib/expo-push";
import { isApnsToken } from "../lib/expo-push";
import { PUSH_CHANNELS } from "../lib/pushChannels";
import { sendApnsNotification, getApnsConfig } from "../lib/apns";
import { db, expoPushTokensTable, notificationsTable, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logAdminAction } from "../lib/auditLogger";

// Strict bounds for the encryption keys the browser supplies. The real
// values are short fixed-length base64url blobs; anything wildly outside
// these ranges is malformed and refused.
const MIN_KEY_LEN = 16;
const MAX_KEY_LEN = 256;
const KEY_CHARSET = /^[A-Za-z0-9_\-=+/]+$/;

const router: IRouter = Router();

/**
 * GET /api/push/vapid-public-key  (public)
 * Returns the application server's VAPID public key. The browser uses
 * it as `applicationServerKey` when calling subscribe().
 */
router.get("/push/vapid-public-key", async (_req, res): Promise<void> => {
  try {
    const publicKey = await getVapidPublicKey();
    res.json({ publicKey });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load VAPID key" });
  }
});

/**
 * POST /api/push/subscribe  (auth)
 * Body: { endpoint, keys: { p256dh, auth } }
 * Persists the subscription so the server can push to it later.
 */
router.post("/push/subscribe", requireAuth, async (req, res): Promise<void> => {
  const sub = req.body as any;
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint : null;
  const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh : null;
  const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth : null;
  if (!endpoint || !p256dh || !auth) {
    res.status(400).json({ error: "Invalid subscription payload" });
    return;
  }
  // Reject anything that isn't a real browser push-service endpoint.
  // This is the SSRF guard: without it, the server would later make
  // outbound POSTs to whatever URL the client supplied.
  if (!isAllowedPushEndpoint(endpoint)) {
    res.status(400).json({ error: "Endpoint is not a recognized push service" });
    return;
  }
  for (const v of [p256dh, auth]) {
    if (v.length < MIN_KEY_LEN || v.length > MAX_KEY_LEN || !KEY_CHARSET.test(v)) {
      res.status(400).json({ error: "Invalid subscription keys" });
      return;
    }
  }
  await upsertSubscription({
    userId: req.userId!,
    endpoint,
    p256dh,
    auth,
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
  });
  res.json({ ok: true });
});

/**
 * POST /api/push/unsubscribe  (auth)
 * Body: { endpoint }
 * Removes a subscription so the server stops pushing to it.
 */
router.post("/push/unsubscribe", requireAuth, async (req, res): Promise<void> => {
  const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : null;
  if (!endpoint) { res.status(400).json({ error: "endpoint required" }); return; }
  await deleteSubscription(req.userId!, endpoint);
  res.json({ ok: true });
});

/**
 * POST /api/push/expo-token  (auth)
 * Body: { token, platform?, deviceId? }
 * Registers an Expo push token for the authenticated user.
 */
/**
 * POST /api/push/apns-token  (auth)
 * Body: { token }  — raw hex APNs device token from native Swift app.
 * Stored with "apns:" prefix so the sending layer can distinguish it.
 */
router.post("/push/apns-token", requireAuth, async (req, res): Promise<void> => {
  const { token, deviceId } = req.body ?? {};
  if (typeof token !== "string" || !/^[0-9a-f]{32,}$/i.test(token)) {
    res.status(400).json({ error: "Invalid APNs device token" });
    return;
  }
  const stored = `apns:${token.toLowerCase()}`;
  await upsertExpoPushToken({
    userId: req.userId!,
    token: stored,
    platform: "ios",
    deviceId: typeof deviceId === "string" ? deviceId : null,
  });
  res.json({ ok: true });
});

router.post("/push/expo-token", requireAuth, async (req, res): Promise<void> => {
  const { token, platform, deviceId } = req.body ?? {};
  if (typeof token !== "string" || !token.startsWith("Expo")) {
    res.status(400).json({ error: "Invalid Expo push token" });
    return;
  }
  await upsertExpoPushToken({
    userId: req.userId!,
    token,
    platform: typeof platform === "string" ? platform : null,
    deviceId: typeof deviceId === "string" ? deviceId : null,
  });
  res.json({ ok: true });
});

/**
 * DELETE /api/push/expo-token  (auth)
 * Body: { token?, deviceId? }
 * Unregisters Expo/APNs push token(s) owned by the authenticated user only.
 * Ownership is enforced — another user's token is never deleted.
 */
router.delete("/push/expo-token", requireAuth, async (req, res): Promise<void> => {
  const { token, tokens, deviceId } = req.body ?? {};
  const tokenList = [
    ...(typeof token === "string" && token.length > 0 ? [token] : []),
    ...(Array.isArray(tokens) ? tokens.filter((value: unknown): value is string => typeof value === "string" && value.length > 0) : []),
  ];
  const uniqueTokens = Array.from(new Set(tokenList)).slice(0, 4);
  const hasDevice = typeof deviceId === "string" && deviceId.length >= 8;
  if (uniqueTokens.length === 0 && !hasDevice) {
    res.status(400).json({ error: "token or deviceId required" });
    return;
  }
  let deleted = 0;
  for (const value of uniqueTokens) {
    deleted += await deleteExpoPushToken(req.userId!, value, null);
  }
  if (hasDevice) {
    deleted += await deleteExpoPushToken(req.userId!, null, deviceId);
  }
  res.json({ ok: true, deleted });
});

/**
 * POST /api/push/test-apns  (admin only)
 * Body: { token }  — raw hex APNs token to send a test notification to.
 * Useful for verifying the APNs pipeline without a real event.
 */
router.post("/push/test-apns", requireAdmin, async (req, res): Promise<void> => {
  const { token } = req.body ?? {};
  if (typeof token !== "string" || !/^[0-9a-f]{32,}$/i.test(token)) {
    res.status(400).json({ error: "Invalid APNs device token" });
    return;
  }
  const config = getApnsConfig();
  if (!config) {
    res.status(503).json({ error: "APNs not configured (APNS_KEY_ID / APNS_KEY_P8 missing)" });
    return;
  }
  const result = await sendApnsNotification(token, {
    title: "Flexa Market — Test 🔔",
    body: "Push notifications fonksyone!",
    sound: "default",
  }, config);
  res.json({ ok: result.ok, error: result.error ?? null, gone: result.gone ?? false });
});

/**
 * GET /api/push/tokens  (admin only)
 * Returns registered push token counts (for debugging).
 */
router.get("/push/tokens", requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db.select().from(expoPushTokensTable);
  res.json({
    total: rows.length,
    apns: rows.filter(r => r.token.startsWith("apns:")).length,
    expo: rows.filter(r => r.token.startsWith("Expo") || r.token.startsWith("ExponentPushToken")).length,
    android: rows.filter(r => r.platform === "android").length,
    ios: rows.filter(r => r.platform === "ios").length,
    unknown: rows.filter(r => !r.platform).length,
  });
});

/**
 * GET /api/push/tokens/detail  (admin only)
 * Returns all tokens with user info — useful for diagnosing missing Android tokens.
 */
router.get("/push/tokens/detail", requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      userId: expoPushTokensTable.userId,
      token: expoPushTokensTable.token,
      platform: expoPushTokensTable.platform,
      deviceId: expoPushTokensTable.deviceId,
      updatedAt: expoPushTokensTable.updatedAt,
      userName: usersTable.name,
    })
    .from(expoPushTokensTable)
    .leftJoin(usersTable, eq(usersTable.id, expoPushTokensTable.userId))
    .orderBy(expoPushTokensTable.updatedAt);

  res.json(rows.map(r => ({
    userId: r.userId,
    userName: r.userName,
    platform: r.platform,
    tokenPrefix: r.token.slice(0, 45) + "…",
    deviceId: r.deviceId,
    updatedAt: r.updatedAt,
  })));
});

/**
 * GET /api/push/manual-recipients?q=...&country=...&countries=...
 * Superadmin-only user picker. Device tokens never leave the server.
 */
router.get("/push/manual-recipients", requireRole("superadmin"), async (req, res): Promise<void> => {
  const query = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  const countryFilter = typeof req.query.country === "string" ? req.query.country.trim() : "";
  const countryFilters = [
    ...(countryFilter ? [countryFilter] : []),
    ...(typeof req.query.countries === "string"
      ? req.query.countries.split(",").map((country) => country.trim()).filter(Boolean)
      : []),
  ];
  const rows = await db
    .select({
      userId: expoPushTokensTable.userId,
      userName: usersTable.name,
      avatar: usersTable.avatar,
      country: usersTable.country,
      notifyPush: usersTable.notifyPush,
    })
    .from(expoPushTokensTable)
    .leftJoin(usersTable, eq(usersTable.id, expoPushTokensTable.userId));

  const recipients = new Map<number, { id: number; name: string; avatar: string | null; deviceCount: number }>();
  for (const row of rows) {
    if (row.notifyPush === false) continue;
    if (countryFilters.length > 0 && !countryFilters.includes(row.country ?? "")) continue;
    const existing = recipients.get(row.userId);
    if (existing) {
      existing.deviceCount += 1;
    } else {
      recipients.set(row.userId, {
        id: row.userId,
        name: row.userName?.trim() || `Itilizatè #${row.userId}`,
        avatar: row.avatar ?? null,
        deviceCount: 1,
      });
    }
  }

  const filtered = Array.from(recipients.values())
    .filter((recipient) => !query
      || recipient.name.toLowerCase().includes(query)
      || String(recipient.id).includes(query))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 25);

  res.json({ recipients: filtered, totalEligibleUsers: recipients.size });
});

/**
 * POST /api/push/manual-send
 * Body: { audience: "all" | "countries" | "country" | "user", countries?, country?, userId?, title, message, url? }
 * Superadmin-only manual push campaign. Tokens remain server-side.
 */
router.post("/push/manual-send", requireRole("superadmin"), async (req, res): Promise<void> => {
  const audience = req.body?.audience;
  const country = typeof req.body?.country === "string" ? req.body.country.trim() : "";
  const countries = Array.isArray(req.body?.countries)
    ? Array.from(new Set(req.body.countries
      .filter((value: unknown): value is string => typeof value === "string")
      .map((value: string) => value.trim())
      .filter(Boolean)))
    : [];
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  const url = typeof req.body?.url === "string" && req.body.url.trim()
    ? req.body.url.trim()
    : "/";
  const requestedUserId = Number(req.body?.userId);

  if (audience !== "all" && audience !== "countries" && audience !== "country" && audience !== "user") {
    res.status(400).json({ error: "Audience must be all, countries, country, or user" });
    return;
  }
  if (!title || title.length > 80) {
    res.status(400).json({ error: "Title is required and must be 80 characters or fewer" });
    return;
  }
  if (!message || message.length > 240) {
    res.status(400).json({ error: "Message is required and must be 240 characters or fewer" });
    return;
  }
  if (!url.startsWith("/") || url.startsWith("//") || url.length > 300) {
    res.status(400).json({ error: "URL must be a valid in-app path beginning with /" });
    return;
  }
  if (audience === "user" && (!Number.isSafeInteger(requestedUserId) || requestedUserId <= 0)) {
    res.status(400).json({ error: "A valid user is required" });
    return;
  }
  if (audience === "country" && (!country || country.length > 100)) {
    res.status(400).json({ error: "A valid country is required" });
    return;
  }
  if (audience === "countries" && (countries.length < 2 || countries.length > 50 || countries.some((value: string) => value.length > 100))) {
    res.status(400).json({ error: "At least two valid countries are required" });
    return;
  }

  const rows = await db
    .select({
      userId: expoPushTokensTable.userId,
      country: usersTable.country,
      notifyPush: usersTable.notifyPush,
    })
    .from(expoPushTokensTable)
    .leftJoin(usersTable, eq(usersTable.id, expoPushTokensTable.userId));

  const eligibleUserIds = Array.from(new Set(
    rows
      .filter((row) => row.notifyPush !== false)
      .map((row) => row.userId),
  ));
  const targetUserIds = audience === "user"
    ? eligibleUserIds.filter((id) => id === requestedUserId)
    : audience === "country" || audience === "countries"
      ? Array.from(new Set(rows
        .filter((row) => row.notifyPush !== false
          && (audience === "country" ? row.country === country : countries.includes(row.country ?? "")))
        .map((row) => row.userId)))
    : eligibleUserIds;

  if (targetUserIds.length === 0) {
    res.status(404).json({ error: audience === "user"
      ? "This user has no active push device"
      : audience === "country" || audience === "countries"
        ? "No active push devices were found in the selected countries"
        : "No active push devices were found" });
    return;
  }

  let inAppStored = 0;
  for (let i = 0; i < targetUserIds.length; i += 250) {
    const batch = targetUserIds.slice(i, i + 250);
    try {
      await db.insert(notificationsTable).values(batch.map((userId) => ({
        userId,
        actorId: req.userId!,
        type: "admin_broadcast",
        message: `${title}: ${message}`,
      })));
      inAppStored += batch.length;
    } catch {
      // Push delivery remains useful even if notification-center persistence fails.
    }
  }

  let acceptedUsers = 0;
  let acceptedDevices = 0;
  let failedDevices = 0;
  let skippedUsers = 0;
  for (let i = 0; i < targetUserIds.length; i += 10) {
    const batch = targetUserIds.slice(i, i + 10);
    const results = await Promise.all(batch.map((userId: number) =>
      sendExpoPushToUser(userId, {
        title,
        body: message,
        sound: "default",
        priority: "high",
        channelId: PUSH_CHANNELS.ADMIN,
        data: { url, type: "admin_broadcast", screen: "notifications", intendedUserId: userId },
      }),
    ));
    acceptedUsers += results.filter((result) => result.acceptedDevices > 0).length;
    acceptedDevices += results.reduce((sum, result) => sum + result.acceptedDevices, 0);
    failedDevices += results.reduce((sum, result) => sum + result.failedDevices, 0);
    skippedUsers += results.filter((result) => result.skippedByPreference).length;
  }

  await logAdminAction(req, {
    actionType: "manual_push_broadcast",
    actionCategory: "system",
    description: `Manual push sent to ${
      audience === "all" ? `${targetUserIds.length} users`
        : audience === "country" ? `${targetUserIds.length} users in ${country}`
          : audience === "countries" ? `${targetUserIds.length} users in ${countries.join(", ")}`
          : `user #${requestedUserId}`
    }`,
    targetType: audience === "all" || audience === "country" || audience === "countries" ? "push_audience" : "user",
    targetId: audience === "user" ? requestedUserId : undefined,
    metadata: {
      audience,
      country: audience === "country" ? country : undefined,
      countries: audience === "countries" ? countries : undefined,
      title,
      message,
      url,
      targetedUsers: targetUserIds.length,
      acceptedUsers,
      acceptedDevices,
      failedDevices,
      skippedUsers,
      inAppStored,
    },
    riskLevel: "medium",
  });

  res.json({
    ok: failedDevices === 0 && acceptedDevices > 0,
    targetedUsers: targetUserIds.length,
    acceptedUsers,
    acceptedDevices,
    failedDevices,
    skippedUsers,
    inAppStored,
    note: "Accepted means Apple/Expo accepted the message; final delivery to the device can occur later.",
  });
});

/**
 * POST /api/push/test-expo  (admin only)
 * Body: { userId }
 * Sends a test Expo push directly to a specific user — shows errors in server logs.
 */
router.post("/push/test-expo", requireAdmin, async (req, res): Promise<void> => {
  const { userId } = req.body ?? {};
  if (!userId || typeof userId !== "number") {
    res.status(400).json({ error: "userId (number) required" });
    return;
  }
  await sendExpoPushToUser(userId, {
    title: "🔔 Test Flexa Push",
    body: "Si ou wè sa — Android push fonksyone!",
    sound: "default",
    channelId: PUSH_CHANNELS.SYSTEM,
    priority: "high",
    data: { url: "/notifications", screen: "notifications", type: "system" },
  });
  res.json({ ok: true, message: "Push sent — check server logs for errors" });
});


    // GET /api/push/apns-status — public, reveals only whether APNs is configured
    router.get("/push/apns-status", (_req, res) => {
    const cfg = getApnsConfig();
    res.json({
      configured: !!cfg,
      keyId: cfg ? cfg.keyId.slice(0, 4) + "..." : null,
      production: cfg?.isProduction ?? null,
    });
    });
    

    // TEMP: GET /api/push/test-ios-latest?key=... — send a test APNs push to the
    // most recently registered iOS device token. Remove after verification.
    router.get("/push/test-ios-latest", async (req, res): Promise<void> => {
    if (req.query.key !== "ting94tx92kq") { res.status(404).end(); return; }
    const cfg = getApnsConfig();
    if (!cfg) { res.status(500).json({ error: "APNs not configured" }); return; }
    const rows = await db.select().from(expoPushTokensTable);
    const ios = rows.filter(r => r.token.startsWith("apns:"))
      .sort((a, b) => new Date(b.updatedAt ?? b.createdAt).getTime() - new Date(a.updatedAt ?? a.createdAt).getTime());
    if (ios.length === 0) {
      const stats: Record<string, number> = {};
      for (const r of rows) {
        const p = r.token.startsWith("apns:") ? "apns" : r.token.startsWith("Expo") ? "expo-old" : r.token.startsWith("Exponent") ? "expo" : "other";
        stats[p] = (stats[p] ?? 0) + 1;
      }
      res.json({ error: "no apns tokens registered", totalTokens: rows.length, byType: stats });
      return;
    }
    const results = [];
    for (const row of ios.slice(0, 3)) {
      const out = await sendApnsNotification(row.token.slice(5), {
        title: "Flexa Market 🍏",
        body: "Tès notifikasyon iPhone — si ou wè sa, tout bagay mache!",
        badge: 1,
        sound: "default",
      }, cfg);
      results.push({ userId: row.userId, tokenTail: row.token.slice(-8), ...out });
    }
    res.json({ tried: results.length, results });
    });
    

    // TEMP: APNs registration debug beacon (in-memory, remove after verification)
    const _apnsDebugEvents: { t: string; stage: string; detail?: string }[] = [];
    router.post("/push/apns-debug", (req, res) => {
    const { stage, detail } = req.body ?? {};
    if (typeof stage === "string" && stage.length < 100) {
      _apnsDebugEvents.push({ t: new Date().toISOString(), stage, detail: typeof detail === "string" ? detail.slice(0, 200) : undefined });
      if (_apnsDebugEvents.length > 50) _apnsDebugEvents.shift();
    }
    res.json({ ok: true });
    });
    router.get("/push/apns-debug", (req, res) => {
    if (req.query.key !== "ting94tx92kq") { res.status(404).end(); return; }
    res.json(_apnsDebugEvents);
    });
    
export default router;
