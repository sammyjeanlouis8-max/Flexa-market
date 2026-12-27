import { Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuth, requireNotRestricted } from "../middlewares/auth";
import { createDigitalChatPaymentRequest, getDigitalChatDevisContext, getDigitalChatPaymentStatus, parsePositiveId, startDigitalChatClientCheckout } from "../lib/digitalChatPayment";
import { logger } from "../lib/logger";

const router = Router();

const paymentLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many payment requests." },
});

router.get(
  "/chat/:conversationId/devis",
  requireAuth,
  async (req, res): Promise<void> => {
    const conversationId = parsePositiveId(req.params.conversationId);
    if (!conversationId) {
      res.status(400).json({ error: "Invalid conversation" });
      return;
    }
    try {
      const result = await getDigitalChatDevisContext({
        conversationId,
        providerId: req.userId!,
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      logger.error({ err, conversationId }, "chat devis context failed");
      res.status(500).json({ error: "Could not load devis" });
    }
  },
);

router.get(
  "/chat/payment-requests/:id/status",
  requireAuth,
  async (req, res): Promise<void> => {
    const paymentRequestId = parsePositiveId(req.params.id);
    if (!paymentRequestId) {
      res.status(400).json({ error: "Invalid devis" });
      return;
    }
    try {
      const result = await getDigitalChatPaymentStatus({
        paymentRequestId,
        clientId: req.userId!,
        userAgent: req.get("user-agent"),
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      logger.error({ err, paymentRequestId }, "client devis status failed");
      res.status(500).json({ error: "Could not read payment status" });
    }
  },
);

router.post(
  "/chat/payment-requests/:id/checkout",
  paymentLimiter,
  requireAuth,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const paymentRequestId = parsePositiveId(req.params.id);
    if (!paymentRequestId) {
      res.status(400).json({ error: "Invalid devis" });
      return;
    }
    try {
      const result = await startDigitalChatClientCheckout({
        paymentRequestId,
        clientId: req.userId!,
        userAgent: req.get("user-agent"),
        body: req.body,
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      logger.error({ err, paymentRequestId }, "client devis checkout failed");
      res.status(500).json({ error: "Payment checkout failed" });
    }
  },
);

router.post(
  "/chat/:conversationId/payment-requests",
  paymentLimiter,
  requireAuth,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const conversationId = parsePositiveId(req.params.conversationId);
    if (!conversationId) {
      res.status(400).json({ error: "Invalid conversation" });
      return;
    }
    try {
      const result = await createDigitalChatPaymentRequest({
        conversationId,
        providerId: req.userId!,
        body: req.body,
        idempotencyHeader: req.header("Idempotency-Key") ?? undefined,
      });
      res.status(result.status).json(result.body);
    } catch (err) {
      logger.error({ err, conversationId }, "chat payment request failed");
      res.status(500).json({ error: "Payment request failed" });
    }
  },
);

export default router;
