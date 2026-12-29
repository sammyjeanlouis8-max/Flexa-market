import { inArray } from "drizzle-orm";
import { db, listingsTable, transactionsTable, usersTable } from "@workspace/db";
import { cleanListingImages } from "./listingMedia";
import { videoThumbnailPath } from "./videoPoster";

export type UserPreview = { id: number; name: string; avatar: string | null };
export type ListingPreview = { id: number; title: string; thumbnail: string | null; sellerId: number };

const ids = (values: Array<number | null | undefined>) =>
  [...new Set(values.filter((v): v is number => Number.isSafeInteger(v) && (v as number) > 0))];

export function listingThumbnail(row: { images?: string[] | null; boostImageUrl?: string | null; boostVideoUrl?: string | null; listingVideoUrl?: string | null }) {
  return cleanListingImages(row.images ?? [])[0] ?? row.boostImageUrl ?? videoThumbnailPath(row.boostVideoUrl || row.listingVideoUrl);
}

export async function userPreviews(values: Array<number | null | undefined>) {
  const list = ids(values);
  const map = new Map<number, UserPreview>();
  if (!list.length) return map;
  const rows = await db.select({ id: usersTable.id, name: usersTable.name, avatar: usersTable.avatar })
    .from(usersTable).where(inArray(usersTable.id, list));
  for (const row of rows) map.set(row.id, { id: row.id, name: row.name, avatar: row.avatar ?? null });
  return map;
}

export async function listingPreviews(values: Array<number | null | undefined>) {
  const list = ids(values);
  const map = new Map<number, ListingPreview>();
  if (!list.length) return map;
  const rows = await db.select({
    id: listingsTable.id, title: listingsTable.title, images: listingsTable.images, sellerId: listingsTable.sellerId,
    boostImageUrl: listingsTable.boostImageUrl, boostVideoUrl: listingsTable.boostVideoUrl, listingVideoUrl: listingsTable.listingVideoUrl,
  }).from(listingsTable).where(inArray(listingsTable.id, list));
  for (const row of rows) map.set(row.id, { id: row.id, title: row.title, thumbnail: listingThumbnail(row), sellerId: row.sellerId });
  return map;
}

export async function withDeliveryPreviews<T extends {
  listingId?: number | null; transactionId?: number | null; sellerId?: number | null; buyerId?: number | null; driverUserId?: number | null;
}>(rows: T[]) {
  if (!rows.length) return rows;
  const missing = ids(rows.filter((r) => !r.listingId).map((r) => r.transactionId));
  const byTx = new Map<number, number>();
  if (missing.length) {
    const txs = await db.select({ id: transactionsTable.id, listingId: transactionsTable.listingId })
      .from(transactionsTable).where(inArray(transactionsTable.id, missing));
    for (const tx of txs) if (tx.listingId) byTx.set(tx.id, tx.listingId);
  }
  const listingOf = (r: T) => r.listingId ?? (r.transactionId ? byTx.get(r.transactionId) : undefined) ?? null;
  const [users, listings] = await Promise.all([
    userPreviews(rows.flatMap((r) => [r.sellerId, r.buyerId, r.driverUserId])),
    listingPreviews(rows.map(listingOf)),
  ]);
  return rows.map((r) => {
    const driver = r.driverUserId ? users.get(r.driverUserId) : undefined;
    const seller = r.sellerId ? users.get(r.sellerId) : undefined;
    const buyer = r.buyerId ? users.get(r.buyerId) : undefined;
    const lid = listingOf(r);
    const listing = lid ? listings.get(lid) : undefined;
    return {
      ...r,
      driverName: driver?.name ?? null,
      driverAvatar: driver?.avatar ?? null,
      sellerName: seller?.name ?? null,
      sellerAvatar: seller?.avatar ?? null,
      buyerName: buyer?.name ?? null,
      buyerAvatar: buyer?.avatar ?? null,
      listingTitle: listing?.title ?? null,
      listingImage: listing?.thumbnail ?? null,
    };
  });
}

export async function withOwnerPreviews<T extends { ownerId?: number | null }>(rows: T[]) {
  const owners = await userPreviews(rows.map((r) => r.ownerId));
  return rows.map((r) => {
    const owner = r.ownerId ? owners.get(r.ownerId) : undefined;
    return { ...r, ownerName: owner?.name ?? null, ownerAvatar: owner?.avatar ?? null };
  });
}

export async function withCustomerPreviews<T extends { customerId?: number | null }>(rows: T[]) {
  const customers = await userPreviews(rows.map((r) => r.customerId));
  return rows.map((r) => {
    const customer = r.customerId ? customers.get(r.customerId) : undefined;
    return { ...r, customerName: customer?.name ?? null, customerAvatar: customer?.avatar ?? null };
  });
}

export async function withPersonPreviews<T extends object>(rows: T[], key: keyof T) {
  const people = await userPreviews(rows.map((r) => r[key] as unknown as number | null));
  return rows.map((r) => {
    const person = people.get(r[key] as unknown as number);
    return { ...r, personName: person?.name ?? null, personAvatar: person?.avatar ?? null };
  });
}
