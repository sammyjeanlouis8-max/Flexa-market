import { Router, type IRouter } from "express";
import { and, desc, eq, gte, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { aiScanEventsTable, db, searchEventsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/auth";
import { isUndefinedTableError } from "../lib/promaxBoostGating";

const router: IRouter = Router();

const TOP_LIMIT = 25;
const ZERO_RESULT_LIMIT = 40;

type QueryCountRow = {
  query: string;
  count: number;
  avgResults: number;
  conversions: number;
};

type CountryDemandRow = {
  country: string;
  count: number;
};

type TrendingRow = {
  query: string;
  recentCount: number;
  priorCount: number;
  delta: number;
  changePct: number | null;
};

function emptyPayload() {
  return {
    mostSearchedProducts: [] as QueryCountRow[],
    mostSearchedAutoParts: [] as QueryCountRow[],
    mostSearchedServices: [] as QueryCountRow[],
    searchesWithoutResults: [] as Array<{
      query: string;
      count: number;
      searchType: string;
      lastSeen: string | null;
    }>,
    demandByCountry: [] as CountryDemandRow[],
    trendingSearches: [] as TrendingRow[],
    imageSearchUsage: {
      searchEvents: 0,
      aiScanTotal: 0,
      aiScanSuccess: 0,
      uniqueContentHashes: 0,
      byMode: [] as Array<{ mode: string; count: number; successCount: number }>,
    },
    barcodeSearchUsage: {
      barcodeEvents: 0,
      qrEvents: 0,
      total: 0,
    },
    conversionRates: {
      total: 0,
      converted: 0,
      rate: 0,
      bySearchType: [] as Array<{
        searchType: string;
        total: number;
        converted: number;
        rate: number;
      }>,
    },
  };
}

function asNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function roundRate(converted: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((converted / total) * 10000) / 100;
}

/** module_scope token match for comma-joined scopes from global search. */
function moduleScopeMatches(token: string) {
  // (^|,)token(,|$) — avoid matching "digital_services" when looking for "services"
  return sql`(${searchEventsTable.moduleScope} ~ ${`(^|,)${token}(,|$)`})`;
}

const productsModuleFilter = or(
  isNull(searchEventsTable.moduleScope),
  eq(searchEventsTable.moduleScope, "market"),
  moduleScopeMatches("market"),
);

const autoPartsModuleFilter = moduleScopeMatches("auto_parts");

const servicesModuleFilter = or(
  moduleScopeMatches("services"),
  moduleScopeMatches("digital_services"),
);

async function topQueries(moduleFilter: SQL | undefined, limit = TOP_LIMIT): Promise<QueryCountRow[]> {
  const rows = (await db
    .select({
      query: searchEventsTable.query,
      count: sql<number>`count(*)::int`,
      avgResults: sql<number>`round(avg(${searchEventsTable.resultCount})::numeric, 1)::float8`,
      conversions: sql<number>`count(*) filter (where ${searchEventsTable.converted} = true)::int`,
    })
    .from(searchEventsTable)
    .where(moduleFilter)
    .groupBy(searchEventsTable.query)
    .orderBy(desc(sql`count(*)`))
    .limit(limit)) as Array<{
    query: string;
    count: number;
    avgResults: number;
    conversions: number;
  }>;

  return rows.map((r) => ({
    query: String(r.query ?? ""),
    count: asNumber(r.count),
    avgResults: asNumber(r.avgResults),
    conversions: asNumber(r.conversions),
  }));
}

/**
 * GET /api/admin/search-intelligence
 * Aggregated search + AI scan analytics for the admin console.
 * Never returns uploaded image bytes — counts / hashes only.
 */
router.get("/admin/search-intelligence", requireAdmin, async (req, res): Promise<void> => {
  try {
    const now = Date.now();
    const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now - 14 * 24 * 60 * 60 * 1000);

    const [
      mostSearchedProducts,
      mostSearchedAutoParts,
      mostSearchedServices,
      zeroResultRows,
      demandByCountryRows,
      recentTrendRows,
      priorTrendRows,
      imageSearchCountRow,
      barcodeCountRow,
      qrCountRow,
      conversionTotals,
      conversionByType,
      aiScanTotals,
      aiScanByMode,
    ] = await Promise.all([
      topQueries(productsModuleFilter),
      topQueries(autoPartsModuleFilter),
      topQueries(servicesModuleFilter),

      db
        .select({
          query: searchEventsTable.query,
          searchType: searchEventsTable.searchType,
          count: sql<number>`count(*)::int`,
          lastSeen: sql<string | null>`max(${searchEventsTable.createdAt})`,
        })
        .from(searchEventsTable)
        .where(eq(searchEventsTable.resultCount, 0))
        .groupBy(searchEventsTable.query, searchEventsTable.searchType)
        .orderBy(desc(sql`count(*)`))
        .limit(ZERO_RESULT_LIMIT),

      db
        .select({
          country: sql<string>`coalesce(nullif(trim(${searchEventsTable.country}), ''), 'Unknown')`,
          count: sql<number>`count(*)::int`,
        })
        .from(searchEventsTable)
        .groupBy(sql`coalesce(nullif(trim(${searchEventsTable.country}), ''), 'Unknown')`)
        .orderBy(desc(sql`count(*)`))
        .limit(40),

      db
        .select({
          query: searchEventsTable.query,
          count: sql<number>`count(*)::int`,
        })
        .from(searchEventsTable)
        .where(gte(searchEventsTable.createdAt, sevenDaysAgo))
        .groupBy(searchEventsTable.query)
        .orderBy(desc(sql`count(*)`))
        .limit(50),

      db
        .select({
          query: searchEventsTable.query,
          count: sql<number>`count(*)::int`,
        })
        .from(searchEventsTable)
        .where(
          and(
            gte(searchEventsTable.createdAt, fourteenDaysAgo),
            lt(searchEventsTable.createdAt, sevenDaysAgo),
          ),
        )
        .groupBy(searchEventsTable.query),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(searchEventsTable)
        .where(eq(searchEventsTable.searchType, "image")),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(searchEventsTable)
        .where(eq(searchEventsTable.searchType, "barcode")),

      db
        .select({ count: sql<number>`count(*)::int` })
        .from(searchEventsTable)
        .where(eq(searchEventsTable.searchType, "qr")),

      db
        .select({
          total: sql<number>`count(*)::int`,
          converted: sql<number>`count(*) filter (where ${searchEventsTable.converted} = true)::int`,
        })
        .from(searchEventsTable),

      db
        .select({
          searchType: searchEventsTable.searchType,
          total: sql<number>`count(*)::int`,
          converted: sql<number>`count(*) filter (where ${searchEventsTable.converted} = true)::int`,
        })
        .from(searchEventsTable)
        .groupBy(searchEventsTable.searchType)
        .orderBy(desc(sql`count(*)`)),

      db
        .select({
          total: sql<number>`count(*)::int`,
          success: sql<number>`count(*) filter (where ${aiScanEventsTable.success} = true)::int`,
          uniqueHashes: sql<number>`count(distinct ${aiScanEventsTable.contentHash})::int`,
        })
        .from(aiScanEventsTable),

      db
        .select({
          mode: aiScanEventsTable.mode,
          count: sql<number>`count(*)::int`,
          successCount: sql<number>`count(*) filter (where ${aiScanEventsTable.success} = true)::int`,
        })
        .from(aiScanEventsTable)
        .groupBy(aiScanEventsTable.mode)
        .orderBy(desc(sql`count(*)`)),
    ]);

    const priorTyped = priorTrendRows as Array<{ query: string; count: number }>;
    const recentTyped = recentTrendRows as Array<{ query: string; count: number }>;
    const zeroTyped = zeroResultRows as Array<{
      query: string;
      searchType: string;
      count: number;
      lastSeen: string | Date | null;
    }>;
    const countryTyped = demandByCountryRows as Array<{ country: string; count: number }>;
    const aiModeTyped = aiScanByMode as Array<{
      mode: string;
      count: number;
      successCount: number;
    }>;
    const conversionTypeTyped = conversionByType as Array<{
      searchType: string;
      total: number;
      converted: number;
    }>;

    const priorMap = new Map<string, number>(
      priorTyped.map((r) => [String(r.query), asNumber(r.count)]),
    );
    const trendingSearches: TrendingRow[] = recentTyped
      .map((r) => {
        const query = String(r.query ?? "");
        const recentCount = asNumber(r.count);
        const priorCount = priorMap.get(query) ?? 0;
        const delta = recentCount - priorCount;
        const changePct: number | null =
          priorCount > 0
            ? Math.round(((recentCount - priorCount) / priorCount) * 1000) / 10
            : recentCount > 0
              ? 100
              : null;
        return {
          query,
          recentCount,
          priorCount,
          delta,
          changePct,
        };
      })
      .sort((a: TrendingRow, b: TrendingRow) => {
        if (b.delta !== a.delta) return b.delta - a.delta;
        return b.recentCount - a.recentCount;
      })
      .slice(0, TOP_LIMIT);

    const total = asNumber((conversionTotals as Array<{ total: number; converted: number }>)[0]?.total);
    const converted = asNumber(
      (conversionTotals as Array<{ total: number; converted: number }>)[0]?.converted,
    );
    const barcodeEvents = asNumber((barcodeCountRow as Array<{ count: number }>)[0]?.count);
    const qrEvents = asNumber((qrCountRow as Array<{ count: number }>)[0]?.count);
    const imageEvents = asNumber((imageSearchCountRow as Array<{ count: number }>)[0]?.count);
    const aiTotals = (aiScanTotals as Array<{
      total: number;
      success: number;
      uniqueHashes: number;
    }>)[0];

    res.json({
      mostSearchedProducts,
      mostSearchedAutoParts,
      mostSearchedServices,
      searchesWithoutResults: zeroTyped.map((r) => ({
        query: String(r.query ?? ""),
        count: asNumber(r.count),
        searchType: String(r.searchType ?? "text"),
        lastSeen: r.lastSeen ? new Date(r.lastSeen).toISOString() : null,
      })),
      demandByCountry: countryTyped.map((r) => ({
        country: String(r.country ?? "Unknown"),
        count: asNumber(r.count),
      })),
      trendingSearches,
      imageSearchUsage: {
        searchEvents: imageEvents,
        aiScanTotal: asNumber(aiTotals?.total),
        aiScanSuccess: asNumber(aiTotals?.success),
        uniqueContentHashes: asNumber(aiTotals?.uniqueHashes),
        byMode: aiModeTyped.map((r) => ({
          mode: String(r.mode ?? ""),
          count: asNumber(r.count),
          successCount: asNumber(r.successCount),
        })),
      },
      barcodeSearchUsage: {
        barcodeEvents,
        qrEvents,
        total: barcodeEvents + qrEvents,
      },
      conversionRates: {
        total,
        converted,
        rate: roundRate(converted, total),
        bySearchType: conversionTypeTyped.map((r) => {
          const t = asNumber(r.total);
          const c = asNumber(r.converted);
          return {
            searchType: String(r.searchType ?? "text"),
            total: t,
            converted: c,
            rate: roundRate(c, t),
          };
        }),
      },
      generatedAt: new Date().toISOString(),
      window: {
        trendingRecentDays: 7,
        trendingPriorDays: 7,
      },
    });
  } catch (err) {
    if (isUndefinedTableError(err)) {
      res.json({ ...emptyPayload(), generatedAt: new Date().toISOString(), tablesReady: false });
      return;
    }
    req.log?.error?.({ err }, "GET /admin/search-intelligence error");
    res.status(500).json({ error: "Failed to load search intelligence" });
  }
});

export default router;
