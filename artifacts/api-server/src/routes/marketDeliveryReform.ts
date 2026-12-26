import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  db,
  listingsTable,
  marketDeliverySettingsTable,
  userAddressesTable,
  usersTable,
} from "@workspace/db";
import { requireAuth } from "../middlewares/auth";
import {
  knownLocalCurrencyForCountry,
  currencyDecimals,
} from "../lib/flexaCurrency";
import { hasContactOnlyListing } from "../lib/contactOnlyCheckout";
import { userHasVerifiedIdentity } from "../lib/userIdentityEligibility";
import { logger } from "../lib/logger";
import {
  assertCountryCurrency,
  buildCartDeliveryQuote,
  deliverySettingsInput,
  DeliveryQuoteError,
  sameDeliveryCountry,
  type DeliveryAddress,
  type DeliverySettings,
  type SellerQuoteInput,
} from "../lib/marketDeliveryReform";
import { verifiedPreviewRoad } from "../lib/marketDeliveryRoad";

const router = Router();
const previewLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  keyGenerator: (req) => `market-delivery-preview:${req.userId}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    code: "RATE_LIMITED",
    error: "Too many delivery previews. Try again in a minute.",
  },
});
const addressId = z.number().int().positive().max(2_147_483_647);
const previewInput = z
  .object({
    addressId,
    items: z
      .array(
        z
          .object({
            listingId: addressId,
            quantity: z.number().int().min(1).max(99),
          })
          .strict(),
      )
      .min(1)
      .max(20),
  })
  .strict();

type SettingsRow = typeof marketDeliverySettingsTable.$inferSelect;
type AddressRow = typeof userAddressesTable.$inferSelect;

function settingsFromRow(row: SettingsRow): DeliverySettings | null {
  if (!row.originAddressId || !row.policy || typeof row.policy !== "object")
    return null;
  const parsed = deliverySettingsInput.safeParse({
    ...row.policy,
    originAddressId: row.originAddressId,
    currency: row.currency,
  });
  return parsed.success
    ? {
        ...parsed.data,
        sellerId: row.sellerId,
        country: row.country,
        updatedAt: row.updatedAt.toISOString(),
      }
    : null;
}

function addressSnapshot(row: AddressRow): DeliveryAddress {
  return {
    id: row.id,
    street: row.street,
    apartment: row.apartment,
    city: row.city,
    region: row.region,
    postalCode: row.postalCode,
    country: row.country,
  };
}

function respondError(res: Response, error: unknown) {
  if (error instanceof DeliveryQuoteError) {
    res.status(error.status).json({ code: error.code, error: error.message });
  } else {
    // Do not log provider URLs, request bodies or private addresses.
    logger.error("Market delivery reform request failed");
    res
      .status(503)
      .json({
        code: "DELIVERY_UNAVAILABLE",
        error: "Delivery settings or quote temporarily unavailable.",
      });
  }
}

/** The authenticated account alone owns its seller configuration. */
router.get("/market/delivery/settings", requireAuth, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const country = req.user?.country ?? "";
    const currency = knownLocalCurrencyForCountry(country);
    if (!currency)
      throw new DeliveryQuoteError(
        "UNSUPPORTED_MARKET",
        "Set a supported marketplace country first.",
      );
    const [row] = await db
      .select()
      .from(marketDeliverySettingsTable)
      .where(eq(marketDeliverySettingsTable.sellerId, req.userId!));
    // Origins are loaded from the existing private address book.
    const origins = await db
      .select({
        id: userAddressesTable.id,
        label: userAddressesTable.label,
        street: userAddressesTable.street,
        city: userAddressesTable.city,
        country: userAddressesTable.country,
      })
      .from(userAddressesTable)
      .where(
        and(
          eq(userAddressesTable.userId, req.userId!),
          eq(userAddressesTable.kind, "ship_from"),
        ),
      );
    const eligibleOrigins = origins.filter((origin) =>
      sameDeliveryCountry(origin.country, country),
    );
    const parsed = row ? settingsFromRow(row) : null;
    const settings =
      parsed &&
      sameDeliveryCountry(parsed.country, country) &&
      parsed.currency === currency &&
      eligibleOrigins.some((origin) => origin.id === parsed.originAddressId)
        ? parsed
        : null;
    res.json({
      country,
      currency,
      currencyDecimals: currencyDecimals(currency),
      settings,
      origins: eligibleOrigins,
      needsReview: !!row && !settings,
      previewOnly: true,
    });
  } catch (error) {
    respondError(res, error);
  }
});

router.put("/market/delivery/settings", requireAuth, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const parsed = deliverySettingsInput.safeParse(req.body);
  if (!parsed.success) {
    res
      .status(400)
      .json({
        code: "INVALID_SETTINGS",
        error: parsed.error.issues[0]?.message ?? "Invalid delivery settings.",
      });
    return;
  }
  try {
    const sellerId = req.userId!;
    if (parsed.data.enabled && !(await userHasVerifiedIdentity(sellerId)).ok) {
      throw new DeliveryQuoteError(
        "VERIFY_IDENTITY",
        "Verify your identity before enabling personal delivery.",
        403,
      );
    }
    const saved = await db.transaction(async (tx) => {
      const [seller] = await tx
        .select({
          id: usersTable.id,
          country: usersTable.country,
          isBanned: usersTable.isBanned,
        })
        .from(usersTable)
        .where(eq(usersTable.id, sellerId))
        .for("update");
      if (!seller || seller.isBanned || !seller.country)
        throw new DeliveryQuoteError(
          "SELLER_UNAVAILABLE",
          "Seller account unavailable.",
          403,
        );
      assertCountryCurrency(seller.country, parsed.data.currency);
      const [origin] = await tx
        .select()
        .from(userAddressesTable)
        .where(
          and(
            eq(userAddressesTable.id, parsed.data.originAddressId),
            eq(userAddressesTable.userId, sellerId),
            eq(userAddressesTable.kind, "ship_from"),
          ),
        )
        .for("update");
      if (
        !origin ||
        !sameDeliveryCountry(origin.country, seller.country) ||
        !origin.street.trim() ||
        !origin.city.trim()
      ) {
        throw new DeliveryQuoteError(
          "INVALID_ORIGIN",
          "Choose your own complete ship-from address in your marketplace.",
          400,
        );
      }
      const { originAddressId, currency, ...policy } = parsed.data;
      const values = {
        originAddressId,
        currency,
        country: seller.country,
        policy,
        updatedAt: new Date(),
      };
      const [row] = await tx
        .insert(marketDeliverySettingsTable)
        .values({ sellerId, ...values })
        .onConflictDoUpdate({
          target: marketDeliverySettingsTable.sellerId,
          set: values,
        })
        .returning();
      return settingsFromRow(row!);
    });
    // Seller ID only. No exact origin, addresses, or identity records in log.
    logger.info({ sellerId }, "Market delivery settings updated");
    res.json({ settings: saved, previewOnly: true });
  } catch (error) {
    respondError(res, error);
  }
});

/**
 * NON-PAYABLE preview, gated off by default until all checkout/payment paths
 * are migrated. An existing static shipping rate is NOT a live carrier quote.
 * Never trust a buyer's distance, origin, method, fee, or carrier.
 */
router.post(
  "/market/delivery/preview",
  requireAuth,
  previewLimiter,
  async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    if (process.env.MARKET_DELIVERY_REFORM_PREVIEW !== "1") {
      res
        .status(503)
        .json({
          code: "PREVIEW_DISABLED",
          error: "Delivery reform preview is not enabled.",
        });
      return;
    }
    const input = previewInput.safeParse(req.body);
    if (
      !input.success ||
      new Set(input.data.items.map((item) => item.listingId)).size !==
        input.data.items.length
    ) {
      res
        .status(400)
        .json({
          code: "INVALID_CART",
          error:
            "Select a saved delivery address and unique listings with valid quantities.",
        });
      return;
    }
    try {
      const { items } = input.data;
      const buyerId = req.userId!;
      const country = req.user?.country ?? "";
      const currency = knownLocalCurrencyForCountry(country);
      if (!currency)
        throw new DeliveryQuoteError(
          "UNSUPPORTED_MARKET",
          "Set a supported marketplace country first.",
        );
      const [destination] = await db
        .select()
        .from(userAddressesTable)
        .where(
          and(
            eq(userAddressesTable.id, input.data.addressId),
            eq(userAddressesTable.userId, buyerId),
            eq(userAddressesTable.kind, "delivery"),
          ),
        );
      if (
        !destination ||
        !sameDeliveryCountry(destination.country, country) ||
        !destination.street.trim() ||
        !destination.city.trim()
      ) {
        throw new DeliveryQuoteError(
          "INVALID_DESTINATION",
          "Select your own complete delivery address in your marketplace.",
          400,
        );
      }
      const listings = await db
        .select()
        .from(listingsTable)
        .where(
          inArray(
            listingsTable.id,
            items.map((i) => i.listingId),
          ),
        );
      if (
        listings.length !== items.length ||
        listings.some((listing) => {
          const quantity = items.find(
            (item) => item.listingId === listing.id,
          )!.quantity;
          return (
            listing.sellerId === buyerId ||
            !sameDeliveryCountry(listing.country, country) ||
            listing.status !== "available" ||
            listing.moderationStatus !== "approved" ||
            listing.lifecycleStatus !== "published" ||
            listing.eligibilityClass !== "allowed" ||
            (listing.stockQuantity == null
              ? quantity !== 1
              : listing.stockQuantity < quantity)
          );
        }) ||
        (await hasContactOnlyListing(listings))
      ) {
        throw new DeliveryQuoteError(
          "LISTINGS_UNAVAILABLE",
          "One or more listings cannot be purchased in this marketplace.",
          409,
        );
      }
      const sellerIds = [
        ...new Set(listings.map((listing) => listing.sellerId)),
      ];
      // Bounded external request fan-out. No partial quote can be paid.
      if (sellerIds.length > 5)
        throw new DeliveryQuoteError(
          "TOO_MANY_SELLERS",
          "Preview up to five sellers at a time.",
        );
      const groups: SellerQuoteInput[] = [];
      for (const sellerId of sellerIds) {
        const [seller] = await db
          .select({
            country: usersTable.country,
            isBanned: usersTable.isBanned,
          })
          .from(usersTable)
          .where(eq(usersTable.id, sellerId));
        if (
          !seller ||
          seller.isBanned ||
          !sameDeliveryCountry(seller.country, country)
        ) {
          throw new DeliveryQuoteError(
            "SELLER_UNAVAILABLE",
            "A seller is not available in this marketplace.",
          );
        }
        const [row] = await db
          .select()
          .from(marketDeliverySettingsTable)
          .where(eq(marketDeliverySettingsTable.sellerId, sellerId));
        const settings = row ? settingsFromRow(row) : null;
        if (
          !settings ||
          !settings.enabled ||
          !sameDeliveryCountry(settings.country, country) ||
          !(await userHasVerifiedIdentity(sellerId)).ok
        ) {
          throw new DeliveryQuoteError(
            "DELIVERY_UNAVAILABLE",
            "A seller does not have verified delivery settings and no live carrier rate is available.",
          );
        }
        const [origin] = await db
          .select()
          .from(userAddressesTable)
          .where(
            and(
              eq(userAddressesTable.id, settings.originAddressId),
              eq(userAddressesTable.kind, "ship_from"),
              eq(userAddressesTable.userId, sellerId),
            ),
          );
        if (!origin || !sameDeliveryCountry(origin.country, country))
          throw new DeliveryQuoteError(
            "INVALID_ORIGIN",
            "A seller's delivery origin is unavailable.",
          );
        const originSnapshot = addressSnapshot(origin);
        const destinationSnapshot = addressSnapshot(destination);
        const sellerItems = listings
          .filter((listing) => listing.sellerId === sellerId)
          .map((listing) => ({
            listingId: listing.id,
            sellerId,
            country: listing.country!,
            quantity: items.find((i) => i.listingId === listing.id)!.quantity,
            weightLbs: listing.weightLbs,
            packageLengthIn: listing.packageLengthIn,
            packageWidthIn: listing.packageWidthIn,
            packageHeightIn: listing.packageHeightIn,
          }));
        groups.push({
          sellerId,
          country,
          currency,
          settings,
          origin: originSnapshot,
          destination: destinationSnapshot,
          items: sellerItems,
          road: await verifiedPreviewRoad(originSnapshot, destinationSnapshot, {
            enabled:
              process.env.MARKET_DELIVERY_REFORM_ROAD_PROVIDER ===
              "photon_osrm",
          }),
          carrierQuotes: [], // No live carrier-rate integration identified on main. Never use static tables.
        });
      }
      const quote = buildCartDeliveryQuote(groups);
      // Never expose a private seller origin, eligibility, address, or carrier cost to the buyer.
      // Non-payable: no quote ID or order is created. No payment API consumes this preview.
      res.json({
        previewOnly: true,
        country: quote.country,
        currency: quote.currency,
        currencyDecimals: currencyDecimals(currency),
        totalFeeMinor: quote.totalFeeMinor,
        quotedAt: quote.quotedAt,
        expiresAt: quote.expiresAt,
        groups: quote.groups.map((group) => ({
          sellerId: group.sellerId,
          feeMinor: group.feeMinor,
        })),
      });
    } catch (error) {
      respondError(res, error);
    }
  },
);

export default router;
