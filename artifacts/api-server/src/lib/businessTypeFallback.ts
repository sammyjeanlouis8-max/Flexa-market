import { inArray, sql, type SQLWrapper } from "drizzle-orm";

/** Parameterize business-type values instead of interpolating a raw IN list. */
export function businessTypeFallback(column: SQLWrapper, types: string[]) {
  return inArray(sql<string>`lower(replace(${column}, '-', '_'))`, types);
}
