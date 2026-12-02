/**
 * AdminSearchIntelligence — Phase 4 search demand dashboard
 * Route: /admin/search-intelligence
 * Real aggregates from search_events + ai_scan_events (no image payloads).
 */
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BarChart3,
  Camera,
  Globe2,
  RefreshCw,
  ScanBarcode,
  Search,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { Button } from "@/components/ui/button";

type QueryCountRow = {
  query: string;
  count: number;
  avgResults: number;
  conversions: number;
};

type ZeroResultRow = {
  query: string;
  count: number;
  searchType: string;
  lastSeen: string | null;
};

type CountryRow = { country: string; count: number };

type TrendingRow = {
  query: string;
  recentCount: number;
  priorCount: number;
  delta: number;
  changePct: number | null;
};

type SearchIntelligence = {
  mostSearchedProducts: QueryCountRow[];
  mostSearchedAutoParts: QueryCountRow[];
  mostSearchedServices: QueryCountRow[];
  searchesWithoutResults: ZeroResultRow[];
  demandByCountry: CountryRow[];
  trendingSearches: TrendingRow[];
  imageSearchUsage: {
    searchEvents: number;
    aiScanTotal: number;
    aiScanSuccess: number;
    uniqueContentHashes: number;
    byMode: Array<{ mode: string; count: number; successCount: number }>;
  };
  barcodeSearchUsage: {
    barcodeEvents: number;
    qrEvents: number;
    total: number;
  };
  conversionRates: {
    total: number;
    converted: number;
    rate: number;
    bySearchType: Array<{
      searchType: string;
      total: number;
      converted: number;
      rate: number;
    }>;
  };
  generatedAt?: string;
  tablesReady?: boolean;
};

function authHeaders() {
  const tk = localStorage.getItem("flexamarket_token");
  return {
    "Content-Type": "application/json",
    ...(tk ? { Authorization: `Bearer ${tk}` } : {}),
  };
}

function fmtNum(n: number) {
  return Number(n || 0).toLocaleString();
}

function fmtPct(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n}%`;
}

function SectionCard({
  title,
  subtitle,
  icon: Icon,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: typeof Search;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card shadow-sm">
      <div className="flex items-start gap-2 border-b border-border/60 px-4 py-3">
        <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-muted">
          <Icon className="h-4 w-4 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">{title}</h2>
          {subtitle ? (
            <p className="text-[11px] text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
      </div>
      <div className="p-3 sm:p-4">{children}</div>
    </section>
  );
}

function QueryTable({
  rows,
  empty,
}: {
  rows: QueryCountRow[];
  empty: string;
}) {
  if (!rows.length) {
    return <p className="px-1 py-4 text-center text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[420px] text-left text-sm">
        <thead>
          <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
            <th className="px-2 py-2 font-semibold">Query</th>
            <th className="px-2 py-2 text-right font-semibold">Searches</th>
            <th className="px-2 py-2 text-right font-semibold">Avg results</th>
            <th className="px-2 py-2 text-right font-semibold">Converted</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.query} className="border-b border-border/40 last:border-0">
              <td className="max-w-[240px] truncate px-2 py-2 font-medium" title={r.query}>
                {r.query}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.count)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                {fmtNum(r.avgResults)}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.conversions)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Kpi({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-3 shadow-sm">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-bold tabular-nums leading-none text-foreground">
        {typeof value === "number" ? fmtNum(value) : value}
      </p>
      {hint ? <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export default function AdminSearchIntelligence() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [data, setData] = useState<SearchIntelligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canAccess = !!(user?.isAdmin || user?.isSuperAdmin);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/search-intelligence", {
        headers: authHeaders(),
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `Error ${res.status}`);
      }
      setData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canAccess) void load();
  }, [canAccess, load]);

  if (!canAccess) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <p className="text-sm text-muted-foreground">Admin access required.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-4 pb-10" data-testid="admin-search-intelligence">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Search className="h-6 w-6 text-[hsl(152,45%,38%)]" />
            <h1 className="text-2xl font-black tracking-tight">
              {t("adminNav.searchIntelligence", { defaultValue: "Search Intelligence" })}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Real demand signals from marketplace search and AI scan events. Image bytes are never
            stored or returned.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void load()}
          disabled={loading}
          className="gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </p>
      )}

      {loading && !data ? (
        <p className="text-sm text-muted-foreground">Loading search intelligence…</p>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi
              label="Conversion rate"
              value={`${data.conversionRates.rate}%`}
              hint={`${fmtNum(data.conversionRates.converted)} / ${fmtNum(data.conversionRates.total)}`}
            />
            <Kpi
              label="Image searches"
              value={data.imageSearchUsage.searchEvents}
              hint={`${fmtNum(data.imageSearchUsage.aiScanTotal)} AI scans`}
            />
            <Kpi
              label="Barcode / QR"
              value={data.barcodeSearchUsage.total}
              hint={`${fmtNum(data.barcodeSearchUsage.barcodeEvents)} barcode · ${fmtNum(data.barcodeSearchUsage.qrEvents)} QR`}
            />
            <Kpi
              label="Zero-result queries"
              value={data.searchesWithoutResults.reduce((a, r) => a + r.count, 0)}
              hint={`${data.searchesWithoutResults.length} unique`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="Most searched products" subtitle="module_scope market / null" icon={Search}>
              <QueryTable rows={data.mostSearchedProducts} empty="No product searches yet." />
            </SectionCard>
            <SectionCard title="Most searched auto parts" subtitle="module_scope auto_parts" icon={Search}>
              <QueryTable rows={data.mostSearchedAutoParts} empty="No auto-parts searches yet." />
            </SectionCard>
            <SectionCard title="Most searched services" subtitle="services + digital_services" icon={Search}>
              <QueryTable rows={data.mostSearchedServices} empty="No service searches yet." />
            </SectionCard>
            <SectionCard
              title="Trending (last 7 days vs prior)"
              subtitle="Rising queries by volume delta"
              icon={TrendingUp}
            >
              {!data.trendingSearches.length ? (
                <p className="px-1 py-4 text-center text-sm text-muted-foreground">
                  Not enough recent search volume to trend.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2 py-2 font-semibold">Query</th>
                        <th className="px-2 py-2 text-right font-semibold">7d</th>
                        <th className="px-2 py-2 text-right font-semibold">Prior</th>
                        <th className="px-2 py-2 text-right font-semibold">Δ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.trendingSearches.map((r) => (
                        <tr key={r.query} className="border-b border-border/40 last:border-0">
                          <td className="max-w-[220px] truncate px-2 py-2 font-medium" title={r.query}>
                            {r.query}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.recentCount)}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">
                            {fmtNum(r.priorCount)}
                          </td>
                          <td
                            className={`px-2 py-2 text-right tabular-nums font-semibold ${
                              r.delta > 0
                                ? "text-emerald-600"
                                : r.delta < 0
                                  ? "text-red-600"
                                  : "text-muted-foreground"
                            }`}
                          >
                            {r.delta > 0 ? "+" : ""}
                            {fmtNum(r.delta)}
                            <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                              {fmtPct(r.changePct)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard
              title="Searches without results"
              subtitle="result_count = 0 — catalog gaps"
              icon={XCircle}
            >
              {!data.searchesWithoutResults.length ? (
                <p className="px-1 py-4 text-center text-sm text-muted-foreground">
                  No zero-result searches recorded.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2 py-2 font-semibold">Query</th>
                        <th className="px-2 py-2 text-right font-semibold">Count</th>
                        <th className="px-2 py-2 font-semibold">Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.searchesWithoutResults.map((r) => (
                        <tr
                          key={`${r.query}:${r.searchType}`}
                          className="border-b border-border/40 last:border-0"
                        >
                          <td className="max-w-[240px] truncate px-2 py-2 font-medium" title={r.query}>
                            {r.query}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.count)}</td>
                          <td className="px-2 py-2 text-xs text-muted-foreground">{r.searchType}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>

            <SectionCard title="Demand by country" subtitle="Where people search from" icon={Globe2}>
              {!data.demandByCountry.length ? (
                <p className="px-1 py-4 text-center text-sm text-muted-foreground">
                  No country-tagged searches yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[280px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2 py-2 font-semibold">Country</th>
                        <th className="px-2 py-2 text-right font-semibold">Searches</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.demandByCountry.map((r) => (
                        <tr key={r.country} className="border-b border-border/40 last:border-0">
                          <td className="px-2 py-2 font-medium">{r.country}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard
              title="Image search usage"
              subtitle="search_type=image + anonymized AI scan counts"
              icon={Camera}
            >
              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Kpi label="Image events" value={data.imageSearchUsage.searchEvents} />
                <Kpi label="AI scans" value={data.imageSearchUsage.aiScanTotal} />
                <Kpi label="AI success" value={data.imageSearchUsage.aiScanSuccess} />
                <Kpi
                  label="Unique hashes"
                  value={data.imageSearchUsage.uniqueContentHashes}
                  hint="content_hash only"
                />
              </div>
              {data.imageSearchUsage.byMode.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[280px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2 py-2 font-semibold">Mode</th>
                        <th className="px-2 py-2 text-right font-semibold">Count</th>
                        <th className="px-2 py-2 text-right font-semibold">Success</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.imageSearchUsage.byMode.map((r) => (
                        <tr key={r.mode} className="border-b border-border/40 last:border-0">
                          <td className="px-2 py-2 font-medium">{r.mode}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.count)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.successCount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No AI scan events yet.</p>
              )}
            </SectionCard>

            <SectionCard title="Barcode / QR + conversions" icon={ScanBarcode}>
              <div className="mb-3 grid grid-cols-3 gap-2">
                <Kpi label="Barcode" value={data.barcodeSearchUsage.barcodeEvents} />
                <Kpi label="QR" value={data.barcodeSearchUsage.qrEvents} />
                <Kpi
                  label="Convert %"
                  value={`${data.conversionRates.rate}%`}
                  hint={`${fmtNum(data.conversionRates.converted)} converted`}
                />
              </div>
              {data.conversionRates.bySearchType.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[280px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border/60 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-2 py-2 font-semibold">Type</th>
                        <th className="px-2 py-2 text-right font-semibold">Total</th>
                        <th className="px-2 py-2 text-right font-semibold">Converted</th>
                        <th className="px-2 py-2 text-right font-semibold">Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.conversionRates.bySearchType.map((r) => (
                        <tr key={r.searchType} className="border-b border-border/40 last:border-0">
                          <td className="px-2 py-2 font-medium">{r.searchType}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.total)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{fmtNum(r.converted)}</td>
                          <td className="px-2 py-2 text-right tabular-nums">{r.rate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No conversion data yet.</p>
              )}
            </SectionCard>
          </div>

          {data.generatedAt ? (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <BarChart3 className="h-3 w-3" />
              Generated {new Date(data.generatedAt).toLocaleString()}
              {data.tablesReady === false ? " · analytics tables not ready" : ""}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
