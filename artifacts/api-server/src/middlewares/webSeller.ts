import type { RequestHandler } from "express";
import { requireSellerModule as enforceSellerModule } from "./sellerModules";

/** Stripe web_v2 checkout / portal routes stay behind this flag. */
export const webEnabled = () => process.env.FLEXA_WEB_PLANS === "1";

/**
 * Seller-module write gate. Always enforces shared entitlements (native + web + legacy).
 * Kept as `requireSellerModule` so web routes that imported webSeller keep working.
 */
export const requireSellerModule: RequestHandler = enforceSellerModule;
