import type { ManufacturerFeedItem } from "@/lib/alibabaWholesaleTheme";
import type { WholesaleProduct } from "@/lib/wholesaleApi";

export function groupProductsByManufacturer(
  products: WholesaleProduct[],
): ManufacturerFeedItem[] {
  const map = new Map<number, ManufacturerFeedItem>();
  for (const p of products) {
    const id = p.sellerId;
    if (!id) continue;
    let row = map.get(id);
    if (!row) {
      row = {
        sellerId: id,
        name: p.sellerName || p.warehouseName || `Supplier #${id}`,
        avatar: p.sellerAvatar,
        verified: p.warehouse?.verificationStatus === "verified",
        city: p.warehouseCity || p.city,
        country: p.country,
        warehouseName: p.warehouseName,
        productCount: 0,
        products: [],
      };
      map.set(id, row);
    }
    row.productCount += 1;
    if (p.warehouse?.verificationStatus === "verified") row.verified = true;
    if (row.products.length < 8) {
      row.products.push({
        id: p.id,
        title: p.title,
        image: p.images?.[0] ?? null,
        unitPrice: p.unitPrice,
        currency: p.currency,
        minOrderQty: p.minOrderQty,
        wholesaleUnitType: p.wholesaleUnitType,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.productCount - a.productCount);
}

export type WholesaleHomeFeedPartition = {
  featured: WholesaleProduct[];
  topMakers: ManufacturerFeedItem[];
  feedMakers: ManufacturerFeedItem[];
};

/**
 * Split one product list across Bulk offers / Top-rated / Manufacturers for you
 * without repeating the same product (or the same manufacturer block) on the home page.
 * When a seller only has products already shown in Featured, they are omitted from later sections.
 */
export function partitionWholesaleHomeFeed(
  products: WholesaleProduct[],
  opts?: {
    featuredLimit?: number;
    topMakersLimit?: number;
    feedLimit?: number;
  },
): WholesaleHomeFeedPartition {
  const featuredLimit = opts?.featuredLimit ?? 6;
  const topMakersLimit = opts?.topMakersLimit ?? 6;
  const feedLimit = opts?.feedLimit ?? 8;

  const seenProductIds = new Set<number>();
  const featured: WholesaleProduct[] = [];
  for (const product of products) {
    if (featured.length >= featuredLimit) break;
    if (!product?.id || seenProductIds.has(product.id)) continue;
    seenProductIds.add(product.id);
    featured.push(product);
  }

  const stripSeen = (makers: ManufacturerFeedItem[]): ManufacturerFeedItem[] =>
    makers
      .map((maker) => ({
        ...maker,
        products: maker.products.filter((p) => !seenProductIds.has(p.id)),
      }))
      .filter((maker) => maker.products.length > 0);

  const remainingMakers = stripSeen(groupProductsByManufacturer(products));
  const topMakers = remainingMakers.slice(0, topMakersLimit);
  for (const maker of topMakers) {
    for (const product of maker.products) seenProductIds.add(product.id);
  }

  const topSellerIds = new Set(topMakers.map((m) => m.sellerId));
  const feedMakers = stripSeen(remainingMakers)
    .filter((maker) => !topSellerIds.has(maker.sellerId))
    .slice(0, feedLimit);

  return { featured, topMakers, feedMakers };
}
