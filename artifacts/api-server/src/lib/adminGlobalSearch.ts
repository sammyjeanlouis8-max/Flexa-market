/**
 * Pure helpers for Flexa Control global search ranking / typing.
 */

export type GlobalSearchBucket =
  | "users"
  | "listings"
  | "orders"
  | "deliveries"
  | "support"
  | "reports";

export function normalizeGlobalSearchQuery(raw: string): string {
  return String(raw ?? "").trim().slice(0, 120);
}

export function looksLikeIdQuery(q: string): boolean {
  return /^\d{1,12}$/.test(q.trim());
}

export function escapeIlike(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export function globalSearchIlikePattern(q: string): string {
  return `%${escapeIlike(q)}%`;
}

/** Stable sort hint: exact id hits first, then prefix, then contains. */
export function rankSearchHit(opts: {
  query: string;
  id?: number | string | null;
  title?: string | null;
}): number {
  const q = opts.query.trim().toLowerCase();
  if (!q) return 0;
  const id = opts.id != null ? String(opts.id) : "";
  if (id && id === q) return 100;
  const title = String(opts.title ?? "").toLowerCase();
  if (title === q) return 90;
  if (title.startsWith(q)) return 70;
  if (title.includes(q)) return 40;
  if (id.includes(q)) return 30;
  return 10;
}
