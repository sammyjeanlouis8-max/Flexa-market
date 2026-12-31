// QA-only. No secret values or provider bodies are logged.
import { pathToFileURL } from "node:url";
const CANDIDATE = "6886f5834c619e691a9b4dcfd215e5bd095460d6";
const STRIPE_ACCOUNT = "acct_1UryedBmGhz0vgbw";
export function validateEnvironment(e, now = Date.now()) {
  if (e.FLEXA_BOOST_QA !== "1" || e.QA_CANDIDATE_SHA !== CANDIDATE) throw Error("Explicit Boost QA candidate required");
  const expires = Date.parse(e.QA_EXPIRES_AT ?? "");
  if (!Number.isFinite(expires) || expires <= now || expires > now + 48*3600000) throw Error("QA lifetime must be within 48 hours");
  if (e.DATABASE_URL) throw Error("External database forbidden");
  if (e.FLEXA_MUSIC_ENABLED !== "false" || e.FLEXA_TV_ENABLED !== "false") throw Error("Music and TV must remain disabled");
  if (!e.SESSION_SECRET || e.SESSION_SECRET.length < 32 || !e.QA_SELLER_PASSWORD || e.QA_SELLER_PASSWORD.length < 16 || !e.QA_BUYER_PASSWORD || e.QA_BUYER_PASSWORD.length < 16 || e.QA_SELLER_PASSWORD === e.QA_BUYER_PASSWORD) throw Error("Distinct QA credentials required");
  const origin = new URL(e.FRONTEND_URL ?? "");
  if (origin.protocol !== "https:" || !origin.hostname.endsWith(".ondigitalocean.app") || !origin.hostname.startsWith("flexa-boost-qa-948-") || origin.pathname !== "/" || origin.username || origin.password || origin.search || origin.hash) throw Error("Dedicated QA origin required");
  for (const name of Object.keys(e)) {
    if (!e[name]) continue;
    if (/^(?:REPLIT_CONNECTORS_HOSTNAME|REPL_IDENTITY|WEB_REPL_RENEWAL|REVENUECAT_SECRET_API_KEY|REVENUECAT_API_KEY|(?:MONCASH|FM_CARD|WASABI|AWS|APNS|SENDGRID|RESEND|GEMINI|GOOGLE|FIREBASE)_.*(?:KEY|SECRET|TOKEN|CREDENTIALS))$/i.test(name)) throw Error("Unexpected integration: "+name);
    if (/^(sk|rk|pk)_live_/.test(e[name])) throw Error("Live Stripe credential forbidden");
  }
  if (!e.STRIPE_SECRET_KEY?.startsWith("sk_test_") || !e.STRIPE_PUBLISHABLE_KEY?.startsWith("pk_test_")) throw Error("Stripe sandbox key pair required");
  if (e.STRIPE_WEBHOOK_SECRET && !e.STRIPE_WEBHOOK_SECRET.startsWith("whsec_")) throw Error("Invalid Stripe webhook secret format");
  if (!e.REVENUECAT_PROJECT_ID || !e.REVENUECAT_V2_SECRET_API_KEY) throw Error("RevenueCat V2 read credentials required");
  return { expires, origin: origin.origin };
}
export async function verifyStripe(e, fetcher = fetch) {
  for (const endpoint of ["account", "balance"]) {
    const res = await fetcher("https://api.stripe.com/v1/"+endpoint, {headers:{Authorization:"Bearer "+e.STRIPE_SECRET_KEY,"Stripe-Version":"2024-06-20"},redirect:"error",signal:AbortSignal.timeout(15000)});
    if (!res.ok) throw Error("Stripe sandbox lookup failed");
    const data = await res.json();
    if (endpoint === "account" ? data.id !== STRIPE_ACCOUNT : data.livemode !== false) throw Error("Stripe account or mode mismatch");
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    validateEnvironment(process.env);
    await verifyStripe(process.env);
    console.log("QA environment guard passed; Stripe isolated account confirmed. No payment performed.");
  } catch (e) {
    console.error("QA preflight refused startup:", e.message);
    process.exitCode = 1;
  }
}
