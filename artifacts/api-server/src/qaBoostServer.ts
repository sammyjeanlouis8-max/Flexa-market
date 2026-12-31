// Disposable Boost staging entry point. Not used by production build.
import express from "express";
import rateLimit from "express-rate-limit";
import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
const deadline = Date.parse(process.env.QA_EXPIRES_AT ?? "");
const dbUrl = new URL(process.env.DATABASE_URL ?? "postgres://invalid/invalid");
if (process.env.FLEXA_BOOST_QA !== "1" || dbUrl.hostname !== "127.0.0.1" ||
    dbUrl.pathname !== "/flexa-boost-qa" || !Number.isFinite(deadline) || deadline <= Date.now() ||
    deadline > Date.now()+48*3600000 || !process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ||
    !process.env.STRIPE_PUBLISHABLE_KEY?.startsWith("pk_test_")) throw Error("Isolated Boost staging required");
const { db, pool, usersTable, categoriesTable, listingsTable, mediaReviewsTable } = await import("@workspace/db");
const { inArray } = await import("drizzle-orm");
const { hashPassword } = await import("./lib/auth");
const { runStartupMigrations } = await import("./lib/migrations");
const row = (await pool.query("SELECT current_database() AS name, to_regclass('public.users') IS NOT NULL AS has_users")).rows[0];
if (row.name !== "flexa-boost-qa" || row.has_users) throw Error("QA database must be empty and disposable");
const pushed = spawnSync("pnpm", ["--filter","@workspace/db","exec","drizzle-kit","push","--force"],{stdio:"inherit",cwd:"/app"});
if (pushed.status !== 0) throw Error("QA schema setup failed");
await runStartupMigrations();
// Each disposable QA database must use a fresh boost-ID namespace. Stripe
// retains Sandbox idempotency keys across restages even though local DB resets.
// Production checkout logic and its idempotency semantics stay untouched.
const firstBoostId = randomInt(1_000_000_000, 1_900_000_000);
const boostSequence = await pool.query("SELECT setval(pg_get_serial_sequence('public.boosts','id'), $1::bigint, false) AS value", [firstBoostId]);
if (Number(boostSequence.rows[0]?.value) !== firstBoostId) throw Error("QA boost sequence initialization failed");
const legacy = ["marie.jean@test.flexa","pierre.louis@test.flexa","roseline.paul@test.flexa","johny.valcin@test.flexa","claudette.joseph@test.flexa","wilner.etienne@test.flexa"];
const users = await db.select({email:usersTable.email}).from(usersTable);
if (users.some(u=>!legacy.includes(u.email))) throw Error("Unexpected QA migration user");
await db.delete(usersTable).where(inArray(usersTable.email,legacy));
const sellerId=randomInt(1_000_000_000,1_900_000_000);
const buyerId=sellerId+1;
const account = {role:"user", country:"United States", preferredLanguage:"en", isVerified:true,isPhoneVerified:true,isAdmin:false,isSuperAdmin:false,notifyPush:false,notifyEmail:false,notifySms:false,eulaAcceptedAt:new Date(),eulaVersion:"2025-05-01"};
await db.insert(usersTable).values([
  {...account,id:sellerId,email:"qa-boost-seller@example.invalid",name:"Synthetic Boost Seller",passwordHash:hashPassword(process.env.QA_SELLER_PASSWORD!)},
  {...account,id:buyerId,email:"qa-boost-viewer@example.invalid",name:"Synthetic Boost Viewer",passwordHash:hashPassword(process.env.QA_BUYER_PASSWORD!)},
]);
const [category] = await db.insert(categoriesTable).values({name:"QA products",slug:"qa-boost-948"}).returning({id:categoriesTable.id});
const key = "uploads/videos/qa-boost-948-fixture.mp4";
const pendingKey = "uploads/videos/qa-boost-948-pending.mp4";
const canonical = "/api/storage/wasabi-image?key="+encodeURIComponent(key);
const pendingCanonical = "/api/storage/wasabi-image?key="+encodeURIComponent(pendingKey);
const origin = process.env.FRONTEND_URL!;
for (const platform of ["iPhone","Android","Web"]) {
  for (const kind of ["video","photo"]) {
    for (const duration of ["1day","7day"]) {
      const [syntheticListing] = await db.insert(listingsTable).values({title:`QA ${platform} ${kind} ${duration}`,description:"Synthetic QA listing. Never a real offer.",price:10,currency:"USD",categoryId:category.id,location:"QA",country:"United States",city:"Jacksonville",sellerId,images:[origin+"/qa-fixtures/cover.png"],listingVideoUrl:kind==="video"?(platform==="Web"&&duration==="7day"?pendingCanonical:canonical):null,stockQuantity:1,status:"available",moderationStatus:"approved",lifecycleStatus:"published"}).returning({id:listingsTable.id});
      // This single, locally generated asset has been deliberately pre-approved as a QA fixture.
      // This is not a moderation test or any production moderation bypass. The distinct pending asset is not approved.
      if(platform==="Web"&&kind==="video"&&duration==="1day"){
        await db.insert(mediaReviewsTable).values({ownerId:sellerId,scope:"boost_video",entityId:syntheticListing.id,assetUrl:canonical,mediaType:"video",status:"approved",progressStep:4,progressLabel:"approved"});
      }
    }
  }
}
const actual=(await import("./app")).default;
const outer=express();
outer.set("trust proxy",1);
outer.use((req,res,next)=>{
  if(Date.now()>=deadline){res.status(410).json({error:"QA expired"});return;}
  res.setHeader("X-Robots-Tag","noindex, nofollow");res.setHeader("X-Flexa-Environment","boost-qa-948");next();
});
outer.get("/qa-health",(_req,res)=>res.set("Cache-Control","no-store").json({status:"ready",environment:"boost-qa-948",candidate:"c67278b0845671006d6cef3ddd1bec783746261c",expiresAt:new Date(deadline).toISOString(),stripeSandbox:true,storageFixture:true}));
outer.use("/api/auth/login",rateLimit({windowMs:60_000,limit:15,standardHeaders:true,legacyHeaders:false}));
outer.get("/qa-fixtures/cover.png",(_req,res)=>res.sendFile("/app/qa-fixtures/cover.png"));
outer.get(["/api/storage/wasabi-image","/api/storage/video-stream"],(req,res)=>{
  if(req.query.key!==key&&req.query.key!==pendingKey){res.status(404).end();return;}
  res.type("video/mp4").sendFile("/app/qa-fixtures/clip.mp4");
});
const readable=/^\/api\/(?:auth\/me|features\/music|version|health|categories(?:\/\d+)?|countries|stats\/home|listings(?:\/\d+(?:\/boosts)?)?|users\/\d+(?:\/listings)?|boost\/(?:methods|random-video|my-active)|booster\/(?:meta|audiences|campaigns|analytics)|videos\/feed|boost-analytics(?:\/[^/]+)?|notifications(?:\/unread-count)?)\/?$/;
const writable=/^\/api\/(?:auth\/(?:login|logout)|listings\/\d+\/boost\/(?:initiate|stripe-checkout)|boost\/(?:estimate|native-video\/(?:quote|activate)|verify-stripe-payment)|booster\/(?:campaigns|events)|boost-analytics\/events|videos\/\d+\/impression)\/?$/;
outer.post("/api/listings/:id/boost/initiate", express.json(), (req,res,next)=>{
  if(req.body?.paymentMethod !== "card"){res.status(403).json({error:"Stripe test card only"});return;}
  next();
});
outer.post("/api/booster/campaigns", express.json(), (req,res,next)=>{
  if(req.body?.mode !== "draft"){res.status(403).json({error:"Native sandbox drafts only"});return;}
  next();
});
outer.use((req,res,next)=>{
  if(req.path.startsWith("/api") && !(req.method==="OPTIONS" || ((req.method==="GET"||req.method==="HEAD")?readable.test(req.path):req.method==="POST"&&writable.test(req.path)))){
    res.status(403).json({error:"Endpoint disabled in Boost QA"});return;
  }
  next();
});
outer.use(actual);
outer.listen(Number(process.env.PORT||8080),"0.0.0.0",()=>console.log("Isolated Boost QA ready; synthetic accounts and assets only."));
