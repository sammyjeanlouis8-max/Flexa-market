/** Shared Wholesale home layout tokens and sizing helpers. */

export const WHOLESALE_UI = {
  headerHeight: 56,
  searchHeight: 44,
  horizontalPadding: 12,
  sectionSpacing: 16,
  cardGap: 10,
  cardRadius: 12,
  imageAspectRatio: 4 / 3,
  actionIconSize: 21,
  actionButtonSize: 46,
  touchTargetMin: 44,
  titleFontSize: 14,
  priceFontSize: 18,
  metadataFontSize: 12,
  sectionTitleFontSize: 17,
  supplierLogoSize: 44,
  supplierPreviewMaxWidth: 160,
  supplierPreviewMaxHeight: 120,
  bottomNavigationHeight: 58,
} as const;

export function getWholesaleCardWidth(
  screenWidth: number,
  columns = 2,
  horizontalPadding = WHOLESALE_UI.horizontalPadding,
  gap = WHOLESALE_UI.cardGap,
): number {
  const cols = Math.max(1, columns);
  return Math.floor(
    (screenWidth - horizontalPadding * 2 - gap * (cols - 1)) / cols,
  );
}

export function wholesaleHomeColumns(width: number): number {
  return width >= 768 ? 3 : 2;
}

/** Display-only minimum order value from stored unit price and MOQ. */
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
