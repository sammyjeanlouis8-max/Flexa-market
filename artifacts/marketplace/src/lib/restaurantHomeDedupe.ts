/**
 * Canonical identity helpers for Flexa Restaurant home collections (web).
 */

export function restaurantCanonicalId(r: { id: number | string }): string {
  return `r:${Number(r.id)}`;
}

export function dishCanonicalId(d: {
  restaurantId: number | string;
  dishModelId?: number | string | null;
  id?: number | string;
  name?: string;
}): string {
  const rid = Number(d.restaurantId);
  const model =
    d.dishModelId != null && Number(d.dishModelId) > 0
      ? Number(d.dishModelId)
      : null;
  if (model != null) return `d:${rid}:m:${model}`;
  const name = String(d.name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (name) return `d:${rid}:n:${name}`;
  return `d:${rid}:i:${Number(d.id) || 0}`;
}

export function uniqueByCanonicalId<T>(
  items: T[],
  getId: (item: T) => string,
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const id = getId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

export function claimRestaurants<T extends { id: number | string }>(
  priorityLists: T[][],
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of priorityLists) {
    for (const item of list) {
      const id = restaurantCanonicalId(item);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push(item);
    }
  }
  return out;
}
