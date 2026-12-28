/**
 * Pure wholesale catalog filter + pagination helpers used by integrity tests.
 * Mirrors GET /wholesale/products filter semantics for disposable fixtures.
 */

export type WholesaleSearchFixture = {
  id: number;
  title: string;
  category: string;
  unitPrice: number;
  minOrderQty: number;
  stockQuantity: number;
  showStock: boolean;
  createdAt: number;
};

export type WholesaleSearchFilters = {
  q?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  maxMoq?: number;
  inStockOnly?: boolean;
  /** When true, sellers with showStock=false are excluded from inStockOnly results. */
  hidePrivateStock?: boolean;
};

export function filterWholesaleFixtures(
  catalog: WholesaleSearchFixture[],
  filters: WholesaleSearchFilters,
): WholesaleSearchFixture[] {
  const q = String(filters.q ?? "").trim().toLowerCase();
  return catalog
    .filter((product) => {
      if (q && !product.title.toLowerCase().includes(q)) return false;
      if (filters.category && product.category !== filters.category) return false;
      if (filters.minPrice != null && product.unitPrice < filters.minPrice) return false;
      if (filters.maxPrice != null && product.unitPrice > filters.maxPrice) return false;
      if (filters.maxMoq != null && product.minOrderQty > filters.maxMoq) return false;
      if (filters.inStockOnly) {
        if (product.stockQuantity <= 0) return false;
        if (filters.hidePrivateStock !== false && !product.showStock) return false;
      }
      return true;
    })
    .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
}

export function paginateWholesaleFixtures(
  rows: WholesaleSearchFixture[],
  offset: number,
  limit: number,
): {
  products: WholesaleSearchFixture[];
  pagination: { offset: number; limit: number; total: number; hasMore: boolean };
} {
  const safeOffset = Math.max(0, Math.floor(offset) || 0);
  const safeLimit = Math.max(1, Math.floor(limit) || 40);
  const slice = rows.slice(safeOffset, safeOffset + safeLimit);
  const next = safeOffset + safeLimit;
  return {
    products: slice,
    pagination: {
      offset: safeOffset,
      limit: safeLimit,
      total: rows.length,
      hasMore: next < rows.length,
    },
  };
}

/** Client load-more loop: advance by server offset/limit; skip empty intermediate pages. */
export async function collectWholesaleSearchPages(opts: {
  catalog: WholesaleSearchFixture[];
  filters: WholesaleSearchFilters;
  startOffset?: number;
  limit?: number;
  maxPages?: number;
  /** Simulate post-query visibility removal that yields empty pages. */
  dropIds?: Set<number>;
}): Promise<{ products: WholesaleSearchFixture[]; offset: number; hasMore: boolean; pages: number }> {
  const limit = opts.limit ?? 40;
  const maxPages = opts.maxPages ?? 20;
  let cursor = opts.startOffset ?? 0;
  let pages = 0;
  const out: WholesaleSearchFixture[] = [];
  const filtered = filterWholesaleFixtures(opts.catalog, opts.filters);

  while (pages < maxPages) {
    pages += 1;
    const page = paginateWholesaleFixtures(filtered, cursor, limit);
    const next = page.pagination.offset + page.pagination.limit;
    const more = page.pagination.hasMore && next > cursor;
    cursor = next;
    const visible = opts.dropIds
      ? page.products.filter((p) => !opts.dropIds!.has(p.id))
      : page.products;

    if (!visible.length && more) {
      continue;
    }

    for (const product of visible) out.push(product);
    const deduped = Array.from(new Map(out.map((p) => [p.id, p])).values());
    return { products: deduped, offset: cursor, hasMore: more, pages };
  }

  return { products: out, offset: cursor, hasMore: false, pages };
}

export function buildWholesaleSearchCatalog(count = 120, stamp = Date.now()): WholesaleSearchFixture[] {
  const rows: WholesaleSearchFixture[] = [];
  for (let i = 1; i <= count; i += 1) {
    const id = stamp + i;
    rows.push({
      id,
      title:
        i === 50
          ? `Integrity Marker After40 ${stamp}`
          : i === 90
            ? `Integrity Marker After80 ${stamp}`
            : `Integrity Bulk ${stamp} #${String(i).padStart(3, "0")}`,
      category: i % 2 === 0 ? "food-beverages" : "packaging-supplies",
      unitPrice: i <= 40 ? 5 : i <= 80 ? 15 : 25,
      minOrderQty: i % 3 === 0 ? 50 : 10,
      stockQuantity: i % 7 === 0 ? 0 : 100 + i,
      showStock: i % 11 !== 0,
      createdAt: stamp + i,
    });
  }
  return rows;
}
