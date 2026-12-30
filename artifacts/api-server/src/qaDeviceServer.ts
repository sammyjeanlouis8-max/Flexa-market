// Only in the temporary QA branch. No production DB or live payment credentials.
import express from "express";
import rateLimit from "express-rate-limit";
import { spawnSync } from "node:child_process";

const deadline = Date.parse(process.env.QA_EXPIRES_AT ?? "");
const database = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/invalid");
// DigitalOcean dev databases require a hyphenated component-name match; CI uses underscores.
const qaDatabaseName = database.pathname.slice(1);
if (process.env.FLEXA_DEVICE_QA !== "1" || !["flexa_qa_device", "flexa-qa-device"].includes(qaDatabaseName) ||
    !Number.isFinite(deadline) || deadline <= Date.now() || deadline > Date.now() + 48 * 3600_000 ||
    !process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32 ||
    !process.env.QA_PASSWORD || process.env.QA_PASSWORD.length < 16 ||
    !process.env.QA_BUYER_PASSWORD || process.env.QA_BUYER_PASSWORD.length < 16 ||
    process.env.QA_BUYER_PASSWORD === process.env.QA_PASSWORD) {
  throw new Error("Refusing to boot outside an explicitly time-limited device QA database");
}
for (const key of Object.keys(process.env)) {
  if (/^(STRIPE_.*(?:SECRET|KEY)|MONCASH_.*(?:SECRET|KEY)|FM_CARD_.*(?:SECRET|KEY)|WASABI_.*(?:SECRET|KEY)|AWS_.*(?:SECRET|KEY)|APNS_.*(?:KEY|TOKEN)|SENDGRID_API_KEY|RESEND_API_KEY)$/i.test(key)) {
    if (process.env[key]) throw new Error("Unexpected live integration credential: " + key);
  }
}

const { db, pool, usersTable, driversTable, deliveriesTable, promoWalletTable } = await import("@workspace/db");
const { eq, inArray } = await import("drizzle-orm");
const { hashPassword } = await import("./lib/auth");
const { runStartupMigrations } = await import("./lib/migrations");
const { flushForceReviewEvents } = await import("./lib/deliveryForceReview");

const result = await pool.query("SELECT current_database() AS name, to_regclass('public.users') IS NOT NULL AS has_users");
if (result.rows[0].name !== qaDatabaseName) throw new Error("QA database name mismatch");
if (!result.rows[0].has_users) {
  // Only on the dedicated, empty DB. Never re-run Drizzle push after migrations.
  const pushed = spawnSync("pnpm", ["--filter", "@workspace/db", "exec", "drizzle-kit", "push", "--force"], { stdio: "inherit", cwd: "/app" });
  if (pushed.status !== 0) throw new Error("QA database initialization failed");
}
const hash = hashPassword(process.env.QA_PASSWORD);
const buyerHash = hashPassword(process.env.QA_BUYER_PASSWORD);
const fixtures = [
  { label: "web", name: "QA Admin Web", role: "admin" },
  { label: "iphone", name: "QA Super Admin iPhone", role: "superadmin" },
  { label: "android", name: "QA Super Admin Android", role: "superadmin" },
  { label: "buyer", name: "QA Synthetic Buyer", role: "user" },
  { label: "seller", name: "QA Synthetic Seller", role: "user" },
  { label: "driver", name: "QA Synthetic Driver", role: "user" },
] as const;
const emails = fixtures.map(f => `qa-${f.label}@example.invalid`);
const existing = await db.select({email: usersTable.email}).from(usersTable);
if (existing.some(u => !emails.includes(u.email))) throw new Error("Unexpected users in QA database before migrations");
// Only the validated isolated DB is reachable. Legacy startup migrations add
// demo accounts with shared passwords. Remove exactly those newly seeded rows
// before serving any request; never run this cleanup on a populated database.
await runStartupMigrations();
await pool.query("SELECT delivery_id FROM delivery_force_reviews LIMIT 0");
const legacyDemoEmails = [
  "marie.jean@test.flexa", "pierre.louis@test.flexa", "roseline.paul@test.flexa",
  "johny.valcin@test.flexa", "claudette.joseph@test.flexa", "wilner.etienne@test.flexa",
];
const postMigration = await db.select({email: usersTable.email}).from(usersTable);
if (postMigration.some(u => !emails.includes(u.email) && !legacyDemoEmails.includes(u.email))) {
  throw new Error("Unexpected users after QA migrations");
}
await db.delete(usersTable).where(inArray(usersTable.email, legacyDemoEmails));

await db.transaction(async tx => {
  const ids: Record<string, number> = {};
  for (const fixture of fixtures) {
    const email = `qa-${fixture.label}@example.invalid`;
    const [user] = await tx.insert(usersTable).values({
      email, name: fixture.name, role: fixture.role, passwordHash: fixture.label === "buyer" ? buyerHash : fixture.role === "user" ? "!deleted!qa-fixture" : hash,
      country: "Haiti", preferredLanguage: "ht", isVerified: true, isPhoneVerified: true,
      isAdmin: fixture.role !== "user", isSuperAdmin: fixture.role === "superadmin",
      adminScopeCountry: fixture.role === "admin" ? "Haiti" : null,
      notifyPush: fixture.role !== "user", notifyEmail: false, notifySms: false,
      eulaAcceptedAt: new Date(), eulaVersion: "2025-05-01",
    }).onConflictDoNothing().returning({id: usersTable.id});
    ids[fixture.label] = user?.id ?? (await tx.select({id: usersTable.id}).from(usersTable).where(eq(usersTable.email,email)))[0].id;
  }
  const [driver] = await tx.select({id: driversTable.id}).from(driversTable).where(eq(driversTable.userId, ids.driver));
  if (!driver) {
    const [d] = await tx.insert(driversTable).values({userId: ids.driver,country:"Haiti",city:"Delmas"}).returning({id: driversTable.id});
    await tx.insert(promoWalletTable).values({userId:ids.driver,balanceUsd:10});
    // No order, real transaction, payment reference, shipping provider or Stripe ID.
    for (let i=0;i<3;i++) await tx.insert(deliveriesTable).values({
      buyerId: ids.buyer, sellerId: ids.seller, driverId:d.id,driverUserId:ids.driver,
      country:"Haiti",deliveryCity:"Delmas",deliveryMethod:"driver",status:"arrived",
      driverEarnings:4,tipUsd:1,totalAmount:5,currency:"USD",
    });
  }
});
const actual = (await import("./app")).default;
const outer = express();
outer.set("trust proxy", 1);
outer.get("/qa-health", (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (Date.now() >= deadline) { res.status(410).json({status:"expired"}); return; }
  res.json({status:"ready",environment:"device-qa",candidate:"3e1aa7fc2e113c0ff660d023bce7ff995cc9c383",expiresAt:new Date(deadline).toISOString()});
});
outer.use("/api/auth/login", rateLimit({windowMs:60_000,limit:15,standardHeaders:true,legacyHeaders:false}));
const allowed = /^(?:\/api\/(?:auth\/(?:login|logout)|push\/(?:expo-token|apns-token|subscribe|unsubscribe)|notifications\/(?:read-all|\d+\/read)|admin\/deliveries\/\d+\/(?:force-review|force-complete)))\/?$/;
const readable = /^(?:\/api\/(?:auth\/me|admin\/(?:me|deliveries|driver-tips|driver-reviews|capabilities|scope|stats|dashboard|emergency\/status|notifications\/feed)|notifications(?:\/\d+|\/unread-count)?|push\/vapid-public-key|features\/music|version|health|categories|stats\/home|listings|countries))\/?$/;
outer.use((req,res,next) => {
  if (Date.now() >= deadline) { res.status(410).json({error:"QA expired"}); return; }
  res.setHeader("X-Robots-Tag","noindex, nofollow");
  res.setHeader("X-Flexa-Environment","device-qa");
  if (req.path.startsWith("/api") &&
      !(req.method === "OPTIONS" || (["GET","HEAD"].includes(req.method) ? readable.test(req.path) : allowed.test(req.path)))) {
    res.status(403).json({error:"Not available in isolated device QA"}); return;
  }
  // No arbitrary webhook, payment, user creation, cancellation or admin modification.
  next();
});
outer.use(actual);
outer.listen(Number(process.env.PORT || 8080), "0.0.0.0", () => {
  console.log("Isolated device QA ready; synthetic fixtures only.");
  flushForceReviewEvents();
  setInterval(() => { if (Date.now() < deadline) flushForceReviewEvents(); }, 30_000).unref();
});
