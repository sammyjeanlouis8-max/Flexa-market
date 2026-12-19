/** Shared Wholesale home layout tokens and sizing helpers. */

export const WHOLESALE_UI = {
  headerHeight: 56,
  searchHeight: 46,

  horizontalPadding: 12,
  sectionSpacing: 16,

  cardGap: 12,
  cardRadius: 14,

  imageAspectRatio: 1,

  actionIconSize: 21,
  actionButtonSize: 44,
  touchTargetMin: 44,

  titleFontSize: 14,
  priceFontSize: 18,
  metadataFontSize: 13,

  sectionTitleFontSize: 19,

  supplierLogoSize: 40,
  supplierPreviewMaxWidth: 160,
  supplierPreviewMaxHeight: 120,

  bottomNavigationHeight: 64,
} as const;

export function wholesaleHomeColumns(width: number): number {
  if (width >= 1200) return 5;
  if (width >= 1024) return 4;
  if (width >= 768) return 3;
  if (width < 320) return 1;
  return 2;
}

/** Keep a single listing the same size as either card of a pair. */
export function wholesaleStoreColumns(
  availableWidth: number,
  _productCount: number,
  fontScale = 1,
): number {
  // Keep the same card width when a search filters the list to one item.
  const usable = availableWidth / Math.max(1, fontScale);
  if (availableWidth < 280 || usable < 242) return 1;
  if (usable >= 880) return 4;
  if (usable >= 568) return 3;
  return 2;
}

export function wholesaleStockState(quantity: number | null | undefined, minimum: number, visible?: boolean) {
  if (visible === false || quantity == null || !Number.isFinite(quantity)) return null;
  if (quantity <= 0) return { key: "wholesale_outOfStock", color: "#B91C1C" };
  if (quantity < minimum) return { key: "wholesale_belowMinimum", color: "#92400E" };
  return { key: "wholesale_inStock", color: "#006047" };
}

export function wholesaleStoreCardWidth(
  availableWidth: number,
  columns: number,
  gap = 12,
): number {
  const safeColumns = Math.max(1, columns);
  return Math.max(
    1,
    Math.floor((availableWidth - gap * (safeColumns - 1)) / safeColumns),
  );
}

export function getWholesaleCardWidth(
  screenWidth: number,
  columns = 2,
  horizontalPadding = WHOLESALE_UI.horizontalPadding,
  gap = WHOLESALE_UI.cardGap,
): number {
  const safeColumns = Math.max(1, columns);
  const availableWidth =
    screenWidth - horizontalPadding * 2 - gap * (safeColumns - 1);
  return Math.max(1, Math.floor(availableWidth / safeColumns));
}

/** Display-only minimum order value from effective unit price and MOQ. */
export function wholesaleMinimumOrderValue(
  unitPrice: number,
  minOrderQty: number,
): number | null {
  if (!Number.isFinite(unitPrice) || !Number.isFinite(minOrderQty)) return null;
  if (unitPrice <= 0 || minOrderQty <= 0) return null;
  const cents = Math.round(unitPrice * 100);
  const qty = Math.round(minOrderQty);
  if (qty <= 0) return null;
  return (cents * qty) / 100;
}

export function formatWholesaleMoney(amount: number, currency = "USD"): string {
  const code = String(currency || "USD").trim().toUpperCase() || "USD";
  const value = Number.isFinite(amount) ? amount : 0;
  const fixed = value.toFixed(2);
  if (code === "USD") return `US$${fixed}`;
  if (code === "HTG") return `HTG ${fixed}`;
  if (code === "DOP") return `DOP ${fixed}`;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      currencyDisplay: "code",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${code} ${fixed}`;
  }
}

const UNIT_KEYS: Record<string, string> = {
  piece: "wholesale_unitPiece",
  pieces: "wholesale_unitPiece",
  box: "wholesale_unitBox",
  boxes: "wholesale_unitBox",
  carton: "wholesale_unitCarton",
  cartons: "wholesale_unitCarton",
  bag: "wholesale_unitBag",
  bags: "wholesale_unitBag",
  pallet: "wholesale_unitPallet",
  pallets: "wholesale_unitPallet",
  pack: "wholesale_unitPack",
  packs: "wholesale_unitPack",
  case: "wholesale_unitCase",
  cases: "wholesale_unitCase",
  kilogram: "wholesale_unitKilogram",
  kg: "wholesale_unitKilogram",
  liter: "wholesale_unitLiter",
  litre: "wholesale_unitLiter",
  dozen: "wholesale_unitDozen",
  bundle: "wholesale_unitBundle",
  bulk: "wholesale_unitBulk",
  custom: "wholesale_unitCustom",
};

export function wholesaleUnitLabel(
  unit: string | null | undefined,
  t: (key: string) => string,
  qty = 1,
): string {
  const raw = String(unit || "").trim();
  if (!raw) return "";
  const key = UNIT_KEYS[raw.toLowerCase()];
  const label = key ? t(key) || raw : raw;
  if (qty === 1) return label;
  const pluralKey = key ? `${key}Plural` : "";
  const plural = pluralKey ? t(pluralKey) : "";
  if (plural) return plural;
  return label;
}
