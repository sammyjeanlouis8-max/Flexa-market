import { sweepModuleSellerPayouts } from "./lib/moduleSellerSettlement";
import { sweepDigitalOrderSettlements } from "./lib/digitalOrderSettlement";
import {flushHandoffs} from "./lib/handoffJobs";
import {flushForceReviewEvents} from "./lib/deliveryForceReview";
import { musicEnabled } from "./lib/musicFeature";
import { createServer } from "http";
import app from "./app";
import { logger } from "./lib/logger";
import { syncSuperAdmins } from "./lib/superAdmins";
import { syncCategories } from "./lib/seedCategories";
import { initSocketServer } from "./lib/socketServer";
import { runSubscriptionExpiryJob } from "./routes/subscription";
import { runLoanRepaymentJob, runLoanAdminRejectionJob } from "./routes/loans";
import { runBoostExpiryJob } from "./routes/boost";
import { runMusicMonthlyReminder } from "./routes/music";
import { runStaleDriverAssignmentJob } from "./routes/delivery";
import { runListingMediaCleanup } from "./lib/listingMedia";
import { runPublicCatalogCleanup } from "./lib/publicCatalogCleanup";


import { ensureBoostVideoUploadSchema, runStartupMigrations } from "./lib/migrations";
import { runHighRiskAutoBlock, runAiActivityMonitor } from "./lib/ai-guardian";
import { registerProcessErrorHandlers } from "./lib/errorMonitor";
import { validateEmailConfig } from "./lib/email";
import { validateStripeCredentials } from "./lib/stripeClient";
import {
  markBoostVideoUploadReady,
  markBoostVideoUploadUnavailable,
} from "./lib/boostVideoUploadReadiness";
import { startBoostVideoUploadCleanupWorker } from "./lib/boostVideoUploadCleanup";
import { startBoostVideoUploadProcessingWorker } from "./routes/storage";
import { startAfterShipPollingWorker } from "./lib/shipmentTracking";
import { startSettlementRecoveryWorker } from "./lib/settlementRecovery";
import { startPromaxRotationWorker } from "./lib/promaxRotation";
import { sweepMediaReviews } from "./lib/mediaReviewService";
import { sweepModulePublicationReviews } from "./lib/modulePublicationReviewSweep";
import { sweepListingAiAutoReviews } from "./lib/listingAiAutoReviewSweep";
import { retryPendingRestaurantReservationRefunds } from "./lib/restaurantStripe";
import { sweepRestaurantIdentityAutoReviews } from "./lib/restaurantIdentityAutoReviewSweep";
import { startServicesSafetyMonitor } from "./lib/servicesSafetyMonitor";
import { ensureAutopartsCategories } from "./lib/autoparts";

registerProcessErrorHandlers();
validateEmailConfig();
validateStripeCredentials();

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const httpServer = createServer(app);
initSocketServer(httpServer);

// ── Listen FIRST so Render marks the deploy as live immediately ───────────────
// DB initialization (migrations, superadmins, categories) happens in the
// background after the port is open.  Render has a startup timeout — if we wait
// for a cold Neon DB before binding the port the deploy is marked "failed" even
// though the code is fine.
httpServer.listen(port, () => {
  logger.info({ port }, "Server listening");

  const initializeBoostVideoUploads = async (): Promise<void> => {
    try {
      await ensureBoostVideoUploadSchema();
      markBoostVideoUploadReady();
      startBoostVideoUploadCleanupWorker();
      startBoostVideoUploadProcessingWorker(logger);
      logger.info("Durable Boost video uploads ready");
    } catch (error) {
      markBoostVideoUploadUnavailable(error);
      logger.warn({ err: error }, "Durable Boost video uploads not ready; retrying");
      const retry = setTimeout(() => {
        void initializeBoostVideoUploads();
      }, 60_000);
      retry.unref();
    }
  };
  void initializeBoostVideoUploads();

  // ── Background DB initialisation ─────────────────────────────────────────
  runStartupMigrations()
    .catch((err) => {
      logger.warn({ err }, "Startup migrations had errors (non-fatal)");
    })
    .then(() => syncSuperAdmins())
    .catch((err) => {
      logger.error({ err }, "syncSuperAdmins failed (server already running)");
    })
    .then(() => syncCategories())
    .catch((err) => {
      logger.error({ err }, "seedCategories failed (server already running)");
    })
    .then(() => ensureAutopartsCategories())
    .catch((err) => {
      logger.error({ err }, "seedAutopartsCategories failed (server already running)");
    })
    .then(async () => {
      // Do not expose a legacy mixed-order feed while PROMAX is still
      // generating.  The worker only starts after this synchronous check.
      await startPromaxRotationWorker();
      logger.info("DB initialisation complete — API server fully ready");
      // Run jobs only after migrations complete so all columns exist
      // security deposit system removed — no longer charged or refunded
      // Run subscription expiry check every 30 minutes
      setInterval(() => { runSubscriptionExpiryJob().catch(() => {}); }, 30 * 60 * 1000);
      runSubscriptionExpiryJob().catch(() => {});
      // Reset isBoosted flag + clear boost fields for expired boosts every 5 minutes
      setInterval(() => { runBoostExpiryJob().catch(() => {}); }, 5 * 60 * 1000);
      runBoostExpiryJob().catch(() => {});
      // Retry only explicitly cancelled reservations with unresolved payments.
      let reservationRefundSweepRunning = false;
      const reconcileReservationRefunds = async () => {
        if (reservationRefundSweepRunning) return;
        reservationRefundSweepRunning = true;
        try { await retryPendingRestaurantReservationRefunds(); }
        catch (err) { logger.error({ err }, "Reservation refund sweep failed"); }
        finally { reservationRefundSweepRunning = false; }
      };
      setInterval(() => { void reconcileReservationRefunds(); }, 5 * 60 * 1000).unref();
      void reconcileReservationRefunds();
      if (process.env.DIGITAL_SERVICE_PAYOUTS_ENABLED === "true") {
        let digitalSettlementRunning = false;
        const settleDigitalOrders = async () => {
          if (digitalSettlementRunning) return;
          digitalSettlementRunning = true;
          try { await sweepDigitalOrderSettlements(); }
          catch (err) { logger.error({ err }, "Digital settlement sweep failed"); }
          finally { digitalSettlementRunning = false; }
        };
        setInterval(() => { void settleDigitalOrders(); }, 5 * 60 * 1000).unref();
        void settleDigitalOrders();
      }
      if (process.env.MODULE_SELLER_PAYOUTS_ENABLED === "true" && process.env.MODULE_SELLER_RELEASE_ENABLED === "true") {
        const sweepModule = () => { void sweepModuleSellerPayouts().catch(err=>logger.error({err},"Module payout sweep failed")); };
        setInterval(sweepModule,30_000).unref();
        sweepModule();
      }
      // Return abandoned driver assignments to the pool after 60 minutes
      setInterval(() => {
        runStaleDriverAssignmentJob()
          .then((count) => {
            if (count > 0) logger.warn({ count }, "Stale driver assignments returned to delivery pool");
          })
          .catch((err) => logger.error({ err }, "Stale driver assignment job failed"));
      }, 5 * 60 * 1000);
      runStaleDriverAssignmentJob()
        .then((count) => {
          if (count > 0) logger.warn({ count }, "Stale driver assignments returned to delivery pool");
        })
        .catch((err) => logger.error({ err }, "Stale driver assignment job failed"));
      runListingMediaCleanup()
        .then((count) => {
          if (count > 0) logger.warn({ count }, "Legacy listings without images were removed");
        })
        .catch((err) => logger.error({ err }, "Listing media cleanup failed"));
      runPublicCatalogCleanup()
        .catch((err) => logger.error({ err }, "Public catalog cleanup failed"));
    });
    // Run loan repayment job every hour
    setInterval(() => { runLoanRepaymentJob().catch(() => {}); }, 60 * 60 * 1000);
    runLoanRepaymentJob().catch(() => {});
    // Auto-reject admin test loan applications after 24h
    setInterval(() => { runLoanAdminRejectionJob().catch(() => {}); }, 60 * 60 * 1000);
    runLoanAdminRejectionJob().catch(() => {});
    // AI Guardian — flag high-risk accounts for administrator review every 30 min
    setInterval(() => { runHighRiskAutoBlock().catch(() => {}); }, 30 * 60 * 1000);
    runHighRiskAutoBlock().catch(() => {});
    // AI Guardian — Claude activity monitor every 2 hours
    setInterval(() => { runAiActivityMonitor().catch(() => {}); }, 2 * 60 * 60 * 1000);
    runAiActivityMonitor().catch(() => {});
    // Music monthly reminder — fires once on the 1st of each month
    if (musicEnabled()) setInterval(() => { runMusicMonthlyReminder().catch(() => {}); }, 60 * 60 * 1000);
    if (musicEnabled()) runMusicMonthlyReminder().catch(() => {});
    // Media moderation: retry stuck analyses + notify creators after 15 min delays
    setInterval(() => { sweepMediaReviews().catch(() => {}); }, 2 * 60 * 1000);
    sweepMediaReviews().catch(() => {});
    // Module publications: auto-approve after 5-minute review window
    setInterval(() => { sweepModulePublicationReviews().catch(() => {}); }, 60_000);
    sweepModulePublicationReviews().catch(() => {});
    // Restaurant identity: auto-approve after 5-minute review window
    setInterval(() => { sweepRestaurantIdentityAutoReviews().catch(() => {}); }, 60_000);
    sweepRestaurantIdentityAutoReviews().catch(() => {});
    // Market listings: AI rapid review auto-approve (16 minute review)
    setInterval(() => { sweepListingAiAutoReviews().catch(() => {}); }, 60_000);
    sweepListingAiAutoReviews().catch(() => {});
    logger.info("API server ready");
      startAfterShipPollingWorker();
      startSettlementRecoveryWorker();
      setInterval(flushHandoffs,60_000).unref();
      setInterval(flushForceReviewEvents,30_000).unref();
      flushForceReviewEvents();
      startServicesSafetyMonitor();

    // ── Graceful shutdown ──────────────────────────────────────────────────
    // When Render deploys a new version it sends SIGTERM to the old instance.
    // We stop accepting new connections immediately, let in-flight requests
    // finish (up to 25 s), then exit cleanly so no request is dropped.
    const shutdown = (signal: string) => {
      logger.info({ signal }, "Received shutdown signal — draining connections");
      httpServer.close((err) => {
        if (err) {
          logger.error({ err }, "Error during graceful shutdown");
          process.exit(1);
        }
        logger.info("All connections closed — exiting cleanly");
        process.exit(0);
      });
      // Hard-kill fallback: if connections don't drain in 25 s, force-exit.
      setTimeout(() => {
        logger.warn("Graceful shutdown timed out after 25 s — forcing exit");
        process.exit(1);
      }, 25_000).unref();
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT",  () => shutdown("SIGINT"));
  });
