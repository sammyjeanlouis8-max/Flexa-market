import handoffRouter from "./handoff";
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { REGISTRATION_ATTEMPTS_PER_HOUR } from "../lib/accountSharingPolicy";
import healthRouter from "./health";
import authRouter from "./auth";
import usersRouter from "./users";
import userAddressesRouter from "./userAddresses";
import marketDeliveryReformRouter from "./marketDeliveryReform";
import categoriesRouter from "./categories";
import listingsRouter from "./listings";
import favoritesRouter from "./favorites";
import videoSavesRouter from "./videoSaves";
import messagesRouter from "./messages";
import offersRouter from "./offers";
import reviewsRouter from "./reviews";
import reportsRouter from "./reports";
import blocksRouter from "./blocks";
import mediaReviewsRouter from "./mediaReviews";
import modulePublicationReviewsRouter from "./modulePublicationReviews";
import adminRouter from "./admin";
import adminOperationsRouter from "./adminOperations";
import statsRouter from "./stats";
import analyticsRouter from "./analytics";
import storageRouter from "./storage";
import boostRouter from "./boost";
import boosterProRouter from "./boosterPro";
import boostAnalyticsRouter from "./boostAnalytics";
import locationsRouter from "./locations";
import commentsRouter from "./comments";
import engagementRouter from "./engagement";
import notificationsRouter from "./notifications";
import transactionsRouter from "./transactions";
import cardCancellationRouter from "./cardCancellation";
import paymentProvidersRouter from "./payment-providers";
import moncashPayRouter from "./moncash-pay";
import moncashOtpRouter from "./moncash-otp";
import pushRouter from "./push";
import jobsRouter from "./jobs";
import supportRouter from "./support";
import s3UploadRouter from "./s3-upload";
import chatbotRouter from "./chatbot";
import flexaAiRouter from "./flexaAi";
import stripeConnectRouter from "./stripeConnect";
import stripeCheckoutRouter from "./stripeCheckout";
import adminStripeTransactionsRouter from "./adminStripeTransactions";
import walletRouter from "./wallet";
import fintechRouter from "./fintech";
import cashoutRouter from "./cashout";
import haitiMoneyRouter from "./haiti-money";
import phoneOtpRouter from "./phone-otp";
import sellerPayoutsRouter from "./seller-payouts";
import sellerAnalyticsRouter from "./sellerAnalytics";
import promoRouter from "./promo";
import subscriptionRouter from "./subscription";
import recoveryRouter from "./recovery";
import videosRouter from "./videos";
import videoProfileRouter from "./videoProfile";
import adminVideosRouter from "./adminVideos";
import presenceRouter from "./presence";
import deliveryRouter from "./delivery";
import transfersRouter from "./transfers";
import agentsRouter from "./agents";
import auditRouter from "./audit";
import translationRouter from "./translation";
import vehicleImagesRouter from "./vehicle-images";
import tipsRouter from "./tips";
import ratingsRouter from "./ratings";
import loansRouter from "./loans";
import creditScoreRouter from "./credit-score";
import ogRouter from "./og";
import bnplRouter from "./bnpl";
import returnsRouter from "./returns";
import visualSearchRouter from "./visual-search";
import vehicleVerifyRouter from "./vehicle-verify";
import aiGuardianRouter from "./ai-guardian";
import calculatorRouter from "./calculator";
import walletMonitorRouter from "./walletMonitor";
import driverSelfieRouter from "./driverSelfie";
import kycRouter from "./kyc";
import sitemapRouter from "./sitemap";
import seoRouter from "./seo";
import referralsRouter from "./referrals";
import promoPurchaseCommissionsRouter from "./promoPurchaseCommissions";
import referralDashboardRouter from "./referralDashboard";
import fraudRouter from "./fraud";
import shippingRouter from "./shipping";
import trackingCenterRouter from "./trackingCenter";
import flexCardRouter from "./flex-card";
import tvRouter from "./tv";
import musicRouter from "./music";
import storeManagerRouter from "./storeManager";
import bridgeRouter from "./bridge";
import wholesaleRouter from "./wholesale";
import wholesaleQuotesRouter from "./wholesaleQuotes";
import restaurantsRouter from "./restaurants";
import beautyRouter from "./beauty";
import servicesRouter from "./services";
import marketplaceFormSchemasRouter from "./marketplaceFormSchemas";
import servicesSafetyRouter from "./servicesSafety";
import globalSearchRouter from "./global-search";
import adminAiControlRouter from "./adminAiControl";
import digitalServicesRouter from "./digitalServices";
import digitalChatPaymentsRouter from "./digitalChatPayments";
import autopartsRouter from "./autoparts";
import smartScanRouter from "./smartScan";
import sellerVerificationRouter from "./sellerVerification";
import homeBannersRouter from "./homeBanners";
import { extractToken, verifyToken } from "../lib/auth";
import { loadAuthUser } from "../middlewares/auth";

const router: IRouter = Router();
router.use(homeBannersRouter);
router.use(bridgeRouter);
router.use(wholesaleRouter);
router.use(wholesaleQuotesRouter);
router.use(restaurantsRouter);
router.use(beautyRouter);
router.use(servicesRouter);
router.use(marketplaceFormSchemasRouter);
router.use(servicesSafetyRouter);
router.use(digitalServicesRouter);
router.use(digitalChatPaymentsRouter);
router.use(globalSearchRouter);
router.use(adminAiControlRouter);
router.use(autopartsRouter);
router.use(smartScanRouter);
router.use(sellerVerificationRouter);

// ─── Rate Limiters ────────────────────────────────────────────────────────────

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Too many requests. Please wait 15 minutes and try again." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Session hydrate (/auth/me) is polled by web + native — keep login brute-force
// strict above, but allow healthy session reads without 15-minute lockouts.
const sessionMeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 90,
  message: { error: "Too many requests. Please slow down." },
  standardHeaders: true,
  legacyHeaders: false,
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: REGISTRATION_ATTEMPTS_PER_HOUR,
  message: { error: "Too many registration attempts. Please try again after the temporary cooldown. Existing accounts remain active.", code: "REGISTRATION_RATE_LIMITED" },
  standardHeaders: true,
  legacyHeaders: false,
});

const setupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { error: "Too many setup attempts. Please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { error: "Too many OTP requests. Please wait 10 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { error: "Too many requests. Please slow down." },
  standardHeaders: true,
  legacyHeaders: false,
});

// Password recovery / change endpoints — strict per-IP cap to prevent
// brute-force or abusive automation while still allowing legitimate retries.
const passwordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { error: "Too many password attempts from this IP. Please wait an hour and try again." },
  standardHeaders: true,
  legacyHeaders: false,
});

const EXEMPT_PATHS = [
  /^\/auth\//,
  /^\/healthz$/,
  /^\/categories/,
  /^\/storage\//,
  /^\/users\/\d+$/,
  /^\/fintech\/vendors$/,
  /^\/home\/banners$/,
];

async function profileCompletionGuard(req: Request, res: Response, next: NextFunction): Promise<void> {
  const isExempt = EXEMPT_PATHS.some(p => p.test(req.path));
  if (isExempt) { next(); return; }

  const token = extractToken(req.headers.authorization);
  if (!token) { next(); return; }

  const payload = verifyToken(token);
  if (!payload) { next(); return; }

  // Request-scoped load — requireAuth on the same request reuses req.user.
  const user = await loadAuthUser(payload.userId);
  if (!user || user.isBanned) { next(); return; }
  if (user.tokenInvalidatedAt && payload.iat * 1000 < new Date(user.tokenInvalidatedAt).getTime()) {
    next();
    return;
  }

  req.userId = user.id;
  req.user = user;

  const profileCompleted = !!(user.name?.trim());
  if (!profileCompleted) {
    res.status(403).json({ error: "Complete your profile to continue", code: "PROFILE_INCOMPLETE" });
    return;
  }

  next();
}

router.use(profileCompletionGuard);

router.use(generalLimiter);
router.use("/auth/register", registerLimiter);
router.use("/auth/setup", setupLimiter);
router.use("/auth/send-otp", otpLimiter);
router.use("/auth/verify-otp", otpLimiter);
router.use("/auth/login", authLimiter);
router.use("/auth/login-temp", authLimiter);
router.use("/auth/login-phone", authLimiter);
router.use("/auth/logout", authLimiter);
router.use("/auth/me", sessionMeLimiter);
router.use("/auth/forgot-password", passwordLimiter);
router.use("/auth/change-password", passwordLimiter);
router.use("/recovery/start", otpLimiter);
router.use("/recovery/verify-otp", otpLimiter);
router.use("/recovery/verify-security", passwordLimiter);
router.use("/recovery/reset-password", passwordLimiter);

router.use(healthRouter);
router.use(authRouter);
router.use(usersRouter);
router.use(userAddressesRouter);
router.use(marketDeliveryReformRouter);
router.use(categoriesRouter);
router.use(boostRouter);
router.use(boosterProRouter);
router.use(boostAnalyticsRouter);
router.use(locationsRouter);
router.use(listingsRouter);
router.use(favoritesRouter);
router.use(videoSavesRouter);
router.use(messagesRouter);
router.use(offersRouter);
router.use(reviewsRouter);
router.use(reportsRouter);
router.use(blocksRouter);
router.use(mediaReviewsRouter);
router.use(modulePublicationReviewsRouter);
router.use(adminRouter);
router.use(adminOperationsRouter);
router.use(statsRouter);
router.use(analyticsRouter);
router.use(storageRouter);
router.use(commentsRouter);
router.use(engagementRouter);
router.use(notificationsRouter);
router.use(handoffRouter);
router.use(transactionsRouter);
router.use(paymentProvidersRouter);
router.use(moncashPayRouter);
router.use(moncashOtpRouter);
router.use(pushRouter);
router.use(jobsRouter);
router.use(supportRouter);
router.use(s3UploadRouter);
router.use(chatbotRouter);
router.use(flexaAiRouter);
router.use(stripeConnectRouter);
router.use(stripeCheckoutRouter);
router.use(adminStripeTransactionsRouter);
router.use(walletRouter);
router.use(haitiMoneyRouter);
router.use(fintechRouter);
router.use(cashoutRouter);
router.use(phoneOtpRouter);
router.use(sellerPayoutsRouter);
router.use(sellerAnalyticsRouter);
router.use(promoRouter);
router.use(subscriptionRouter);
router.use("/recovery", otpLimiter);
router.use(recoveryRouter);
router.use(videosRouter);
router.use(videoProfileRouter);
router.use(adminVideosRouter);
router.use(presenceRouter);
router.use(deliveryRouter);
router.use(transfersRouter);
router.use(agentsRouter);
router.use(auditRouter);
router.use(translationRouter);
router.use(vehicleImagesRouter);
router.use(tipsRouter);
router.use(ratingsRouter);
router.use(loansRouter);
router.use(creditScoreRouter);
router.use(ogRouter);
router.use(bnplRouter);
router.use(returnsRouter);
router.use(cardCancellationRouter);
router.use(visualSearchRouter);
router.use(vehicleVerifyRouter);
router.use(aiGuardianRouter);
router.use(calculatorRouter);
router.use(walletMonitorRouter);
router.use(driverSelfieRouter);
router.use(kycRouter);
router.use(sitemapRouter);
router.use(seoRouter);
router.use(fraudRouter);
router.use(trackingCenterRouter);
router.use(shippingRouter);
router.use(flexCardRouter);
router.use(referralsRouter);
router.use(promoPurchaseCommissionsRouter);
router.use(referralDashboardRouter);
router.use(tvRouter);
router.use(musicRouter);
router.use(storeManagerRouter);

export default router;
