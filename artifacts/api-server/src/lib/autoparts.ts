import { eq } from "drizzle-orm";
import { db, autopartsStoresTable, autopartsCategoriesTable } from "@workspace/db";
import {
  AUTOPARTS_IDENTIFIER_TYPES,
} from "./autopartsAccess";
import { AUTOPARTS_CATEGORIES } from "./autopartsCategoriesCatalog";
export {
  allowedAutopartsCurrencies,
  canPublishListing,
  currencyForAutopartsCountry,
  isValidCondition,
} from "./autopartsPublishGate";

export function slugify(input: string): string {
  return String(input || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "store";
}

export function normalizeIdentifier(raw: string | null | undefined): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[\s\-_.]/g, "");
}

export function isValidIdentifierType(type: string): boolean {
  return (AUTOPARTS_IDENTIFIER_TYPES as readonly string[]).includes(type);
}

export async function assertStoreOwner(
  storeId: number,
  userId: number,
): Promise<typeof autopartsStoresTable.$inferSelect | null> {
  const [store] = await db
    .select()
    .from(autopartsStoresTable)
    .where(eq(autopartsStoresTable.id, storeId))
    .limit(1);
  if (!store || store.ownerId !== userId) return null;
  return store;
}

export async function getOwnedStore(
  userId: number,
): Promise<typeof autopartsStoresTable.$inferSelect | null> {
  const [store] = await db
    .select()
    .from(autopartsStoresTable)
    .where(eq(autopartsStoresTable.ownerId, userId))
    .limit(1);
  return store ?? null;
}

export function stripPrivateStoreFields<T extends Record<string, unknown>>(store: T): Omit<T, "docsPrivateKeys" | "taxId" | "adminNotes"> {
  const {
    docsPrivateKeys: _docs,
    taxId: _tax,
    adminNotes: _notes,
    ...rest
  } = store as T & {
    docsPrivateKeys?: unknown;
    taxId?: unknown;
    adminNotes?: unknown;
  };
  return rest;
}

export function fromMinorUnits(minor: number, currency = "USD"): number {
  const n = Number(minor) || 0;
  if (currency.toUpperCase() === "JPY") return n;
  return Math.round(n) / 100;
}

export function toMinorUnits(amount: number, currency = "USD"): number {
  const n = Number(amount) || 0;
  if (currency.toUpperCase() === "JPY") return Math.round(n);
  return Math.round(n * 100);
}

/** Idempotent taxonomy seed — categories only, never stores/products. */
export async function ensureAutopartsCategories() {
  for (const cat of AUTOPARTS_CATEGORIES) {
    const [row] = await db
      .select({ id: autopartsCategoriesTable.id })
      .from(autopartsCategoriesTable)
      .where(eq(autopartsCategoriesTable.slug, cat.slug))
      .limit(1);
    if (row) {
      await db
        .update(autopartsCategoriesTable)
        .set({
          nameEn: cat.nameEn,
          nameFr: cat.nameFr,
          nameHt: cat.nameHt,
          nameEs: cat.nameEs,
          sortOrder: cat.sortOrder,
          imageUrl: cat.imageUrl,
          isActive: true,
          updatedAt: new Date(),
        })
        .where(eq(autopartsCategoriesTable.id, row.id));
    } else {
      await db.insert(autopartsCategoriesTable).values({
        slug: cat.slug,
        nameEn: cat.nameEn,
        nameFr: cat.nameFr,
        nameHt: cat.nameHt,
        nameEs: cat.nameEs,
        sortOrder: cat.sortOrder,
        imageUrl: cat.imageUrl,
        isActive: true,
      });
    }
  }
}
