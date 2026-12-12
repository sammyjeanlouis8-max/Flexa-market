/**
 * Flexa Wholesale B2B packaging rules — shared validation for publish + quotes.
 * Retail single-item "unit" listings are not allowed for public catalog.
 */

export const WHOLESALE_PACKAGING_TYPES = [
  "dozen",
  "carton",
  "box",
  "bag",
  "bundle",
  "case",
  "pallet",
  "bulk",
  "custom",
] as const;

export type WholesalePackagingType = (typeof WHOLESALE_PACKAGING_TYPES)[number];

/** B2B wholesale never sells as retail single-piece MOQ=1. */
export const WHOLESALE_MIN_MOQ = 2;

export function normalizePackagingType(raw: unknown): WholesalePackagingType | null {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  if (!v) return null;
  // Accept common aliases
  const aliases: Record<string, WholesalePackagingType> = {
    dozen: "dozen",
    doz: "dozen",
    carton: "carton",
    cartons: "carton",
    box: "box",
    boxes: "box",
    bag: "bag",
    bags: "bag",
    bundle: "bundle",
    bundles: "bundle",
    case: "case",
    cases: "case",
    pallet: "pallet",
    pallets: "pallet",
    bulk: "bulk",
    bulkunit: "bulk",
    bulkunits: "bulk",
    custom: "custom",
    customlot: "custom",
    lot: "custom",
  };
  return aliases[v] ?? null;
}

export function isWholesaleConfigComplete(input: {
  wholesaleUnitType?: unknown;
  itemsPerPackage?: unknown;
  minOrderQty?: unknown;
  quantityIncrement?: unknown;
  unitPrice?: unknown;
}): boolean {
  const pack = normalizePackagingType(input.wholesaleUnitType);
  if (!pack) return false;
  const items = Math.floor(Number(input.itemsPerPackage));
  const moq = Math.floor(Number(input.minOrderQty));
  const inc = Math.floor(Number(input.quantityIncrement));
  const price = Number(input.unitPrice);
  if (!Number.isFinite(items) || items < 1) return false;
  if (!Number.isFinite(moq) || moq < WHOLESALE_MIN_MOQ) return false;
  if (!Number.isFinite(inc) || inc < 1) return false;
  if (!Number.isFinite(price) || price <= 0) return false;
  return true;
}

export function validateWholesaleQuantity(
  quantity: number,
  minimum: number,
  increment: number,
  availableStock: number,
): boolean {
  return (
    Number.isSafeInteger(quantity) &&
    Number.isSafeInteger(minimum) &&
    Number.isSafeInteger(increment) &&
    Number.isSafeInteger(availableStock) &&
    minimum >= 2 &&
    increment >= 1 &&
    availableStock >= 0 &&
    quantity >= minimum &&
    quantity <= availableStock &&
    (quantity - minimum) % increment === 0
  );
}

/** Clamp buyer package qty to MOQ / increment / stock. */
export function clampWholesaleQty(
  qty: number,
  opts: { minOrderQty: number; quantityIncrement: number; stockQuantity: number | null | undefined },
): number {
  const moq = Math.max(WHOLESALE_MIN_MOQ, Math.floor(opts.minOrderQty) || WHOLESALE_MIN_MOQ);
  const inc = Math.max(1, Math.floor(opts.quantityIncrement) || 1);
  let q = Math.max(moq, Math.floor(Number(qty) || moq));
  // Snap up to next valid increment step from MOQ
  const steps = Math.ceil((q - moq) / inc);
  q = moq + steps * inc;
  if (opts.stockQuantity != null && Number.isFinite(opts.stockQuantity)) {
    const stock = Math.max(0, Math.floor(opts.stockQuantity));
    if (stock < moq) return moq; // seller inventory issue — still show MOQ
    while (q > stock) q -= inc;
    if (q < moq) q = moq;
  }
  return q;
}

export function totalItemsForQty(qty: number, itemsPerPackage: number): number {
  return Math.max(0, Math.floor(qty) * Math.max(1, Math.floor(itemsPerPackage) || 1));
}

export function parseWholesaleTiers(input: unknown): Array<{
  minQuantity: number;
  maxQuantity: number | null;
  unitPrice: number;
}> | null {
  if (!Array.isArray(input)) {
    return null;
  }

  const rows: Array<{
    minQuantity: number;
    maxQuantity: number | null;
    unitPrice: number;
  }> = [];

  for (const tier of input) {
    if (!tier || typeof tier !== "object") {
      return null;
    }
    const record = tier as Record<string, unknown>;
    const minQuantity = Number(record.minQuantity ?? 1);
    const maxQuantity =
      record.maxQuantity == null || record.maxQuantity === ""
        ? null
        : Number(record.maxQuantity);
    const unitPrice = Number(record.unitPrice);

    if (
      !Number.isSafeInteger(minQuantity) ||
      minQuantity < 1 ||
      (maxQuantity !== null &&
        (!Number.isSafeInteger(maxQuantity) || maxQuantity < minQuantity)) ||
      !Number.isFinite(unitPrice) ||
      unitPrice <= 0
    ) {
      return null;
    }

    rows.push({ minQuantity, maxQuantity, unitPrice });
  }

  return rows;
}

/** Resolve unit price for a quantity using price tiers (MOQ-aware). */
export function priceForWholesaleQty(
  product: {
    unitPrice: number;
    tiers?: Array<{ minQuantity: number; maxQuantity: number | null; unitPrice: number }> | null;
  },
  qty: number,
): number {
  const sorted = [...(product.tiers ?? [])].sort((a, b) => b.minQuantity - a.minQuantity);
  for (const tier of sorted) {
    const inMin = qty >= tier.minQuantity;
    const inMax = tier.maxQuantity == null || qty <= tier.maxQuantity;
    if (inMin && inMax) return tier.unitPrice;
  }
  return product.unitPrice;
}

export function validateWholesalePublishFields(body: {
  wholesaleUnitType?: unknown;
  itemsPerPackage?: unknown;
  minOrderQty?: unknown;
  quantityIncrement?: unknown;
  unitPrice?: unknown;
}): { ok: true; packaging: WholesalePackagingType; itemsPerPackage: number; minOrderQty: number; quantityIncrement: number } | { ok: false; error: string } {
  const packaging = normalizePackagingType(body.wholesaleUnitType);
  if (!packaging) {
    return {
      ok: false,
      error:
        "Wholesale packaging type is required (dozen, carton, box, bag, bundle, case, pallet, bulk, or custom). Retail single-item units are not allowed.",
    };
  }
  const itemsPerPackage = Math.max(1, Math.floor(Number(body.itemsPerPackage) || 0));
  if (!Number.isFinite(Number(body.itemsPerPackage)) || itemsPerPackage < 1) {
    return { ok: false, error: "Items per package must be at least 1" };
  }
  const minOrderQty = Math.max(WHOLESALE_MIN_MOQ, Math.floor(Number(body.minOrderQty) || 0));
  if (!Number.isFinite(Number(body.minOrderQty)) || Number(body.minOrderQty) < WHOLESALE_MIN_MOQ) {
    return {
      ok: false,
      error: `Minimum order quantity (packages) must be at least ${WHOLESALE_MIN_MOQ} for wholesale`,
    };
  }
  const quantityIncrement = Math.max(1, Math.floor(Number(body.quantityIncrement) || 1));
  const unitPrice = Number(body.unitPrice);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    return { ok: false, error: "Wholesale price per package is required" };
  }
  return { ok: true, packaging, itemsPerPackage, minOrderQty, quantityIncrement };
}
