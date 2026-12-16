/**
 * Canonical identity helpers for Flexa Restaurant home collections.
 * Pure JS mirror of restaurantHomeDedupe.ts for Node test runners.
 */

function restaurantCanonicalId(r) {
  return `r:${Number(r.id)}`;
}

function dishCanonicalId(d) {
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

function uniqueByCanonicalId(items, getId) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const id = getId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

function mergeUniqueById(existing, incoming, getId) {
  const seen = new Set(existing.map(getId).filter(Boolean));
  const out = [...existing];
  for (const item of incoming) {
    const id = getId(item);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

function claimRestaurants(priorityLists) {
  const seen = new Set();
  const out = [];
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

module.exports = {
  restaurantCanonicalId,
  dishCanonicalId,
  uniqueByCanonicalId,
  mergeUniqueById,
  claimRestaurants,
};
