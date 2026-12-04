/**
 * Pure Autoparts publish/currency helpers (no DB import — safe for unit tests).
 */
import {
  AUTOPARTS_CONDITIONS,
  canTransitionAutopartsListing,
} from "./autopartsAccess";

export function isValidCondition(condition: string): boolean {
  return (AUTOPARTS_CONDITIONS as readonly string[]).includes(condition);
}

/**
 * A listing may publish only when the store is approved and required fields exist.
 */
export function canPublishListing(input: {
  storeStatus: string;
  title?: string | null;
  priceMinor?: number | null;
  quantity?: number | null;
  photos?: string[] | null;
  categoryId?: number | null;
  condition?: string | null;
  currentStatus?: string | null;
}): { ok: boolean; reason?: string } {
  if (input.storeStatus !== "approved") {
    return { ok: false, reason: "Store must be approved before publishing listings" };
  }
  if (!String(input.title || "").trim()) {
    return { ok: false, reason: "Title is required" };
  }
  if (input.priceMinor == null || Number(input.priceMinor) <= 0) {
    return { ok: false, reason: "Valid price is required" };
  }
  if (input.quantity == null || Number(input.quantity) < 0) {
    return { ok: false, reason: "Valid stock quantity is required" };
  }
  const photos = Array.isArray(input.photos) ? input.photos.filter(Boolean) : [];
  if (photos.length < 1) {
    return { ok: false, reason: "At least one product image is required before publication" };
  }
  if (input.categoryId == null || !Number(input.categoryId)) {
    return { ok: false, reason: "Category is required" };
  }
  if (!input.condition || !isValidCondition(String(input.condition))) {
    return { ok: false, reason: "Condition is required" };
  }
  const from = String(input.currentStatus || "draft");
  if (from !== "published" && !canTransitionAutopartsListing(from, "published")) {
    return { ok: false, reason: `Cannot publish from status ${from}` };
  }
  return { ok: true };
}

/** Authorized listing currencies by store country (platform rules). */
export function currencyForAutopartsCountry(country: string | null | undefined): string {
  const c = String(country || "").trim().toLowerCase();
  if (!c) return "USD";
  if (c === "ht" || c.includes("haiti") || c.includes("haïti")) return "HTG";
  if (c === "do" || c.includes("dominican") || c.includes("dominicaine") || c.includes("dominicana")) {
    return "DOP";
  }
  return "USD";
}

export function allowedAutopartsCurrencies(country: string | null | undefined): string[] {
  const primary = currencyForAutopartsCountry(country);
  return primary === "USD" ? ["USD"] : [primary, "USD"];
}
