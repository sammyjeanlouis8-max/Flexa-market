import rateLimit from "express-rate-limit";
import type { NextFunction, Request, Response } from "express";

/** Customer and seller writes across restaurant, beauty, services, wholesale, and autoparts. */
export const moduleWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please wait a moment." },
});

export function limitModuleWrites(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  void moduleWriteLimiter(req, res, next);
}
