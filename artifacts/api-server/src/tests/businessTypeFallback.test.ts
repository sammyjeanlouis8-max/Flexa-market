import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { businessTypeFallback } from "../lib/businessTypeFallback";

const dialect = new PgDialect();
const column = sql`business_type`;

describe("business-type fallback filters", () => {
  it("keeps normalization of the database column and binds every value", () => {
    const query = dialect.sqlToQuery(businessTypeFallback(column, ["barbershop", "hair_salon"]));
    expect(query.sql).toContain("lower(replace(business_type, '-', '_'))");
    expect(query.sql).toMatch(/in \(\$1, \$2\)/i);
    expect(query.params).toEqual(["barbershop", "hair_salon"]);
    expect(query.sql).not.toContain("hair_salon");
  });

  it("keeps a value containing an apostrophe out of SQL text", () => {
    const value = "customer's category";
    const query = dialect.sqlToQuery(businessTypeFallback(column, [value]));
    expect(query.params).toEqual([value]);
    expect(query.sql).not.toContain(value);
  });

  it("does not widen the result when the fallback list is empty", () => {
    const query = dialect.sqlToQuery(businessTypeFallback(column, []));
    expect(query.sql).toBe("false");
    expect(query.params).toEqual([]);
  });
});
