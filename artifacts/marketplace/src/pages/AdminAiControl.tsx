import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Activity, Brain, Loader2, RefreshCw, Search } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { isSuperAdminUser } from "@/lib/adminCountryAccess";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";

type ControlPayload = {
  providerStatus?: Record<string, unknown>;
  runtimeFlags?: Record<string, unknown>;
  rateLimits?: Record<string, unknown>;
  usage?: Record<string, number | string>;
};

type SearchIntel = {
  mostSearchedProducts?: Array<{ query: string; searches: number }>;
  mostSearchedServices?: Array<{ query: string; searches: number }>;
  mostSearchedAutoParts?: Array<{ query: string; searches: number }>;
  searchesWithoutResults?: Array<{ query: string; searches: number; country?: string }>;
  searchDemandByCountry?: Array<{ country: string; searches: number }>;
  trendingSearches?: Array<{ query: string; searches: number }>;
  note?: string;
  noData?: boolean;
  empty?: boolean;
  code?: string;
  error?: string;
  detail?: string;
};

function Stat({ label, value }: { label: string; value: string | number | undefined }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums text-foreground">{value ?? "—"}</p>
    </div>
  );
}

function ListBlock({ title, rows }: { title: string; rows?: Array<{ query?: string; country?: string; searches: number }> }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h3 className="text-sm font-bold text-foreground">{title}</h3>
      {!rows?.length ? (
        <p className="mt-2 text-sm text-muted-foreground">No recorded data yet.</p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {rows.slice(0, 12).map((row, i) => (
            <li key={`${row.query || row.country}-${i}`} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate text-foreground">{row.query || row.country || "—"}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{row.searches}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AdminAiControl() {
  const { t } = useTranslation();
  const { user, token } = useAuth();
  const isSuperAdmin = isSuperAdminUser(user as any);
  const [loading, setLoading] = useState(true);
  const [control, setControl] = useState<ControlPayload | null>(null);
  const [intel, setIntel] = useState<SearchIntel | null>(null);
  const [ping, setPing] = useState<{ ok?: boolean; latencyMs?: number; error?: string; model?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const c = await apiFetch<ControlPayload>("/api/admin/ai/control");
      setControl(c);
      try {
        const s = await apiFetch<SearchIntel>("/api/admin/ai/search-intelligence?days=30");
        setIntel(s);
      } catch (intelErr: any) {
        // Distinguish analytics failure from empty data — never treat 503 as “no searches”.
        setIntel({
          error: intelErr?.message || "Search intelligence unavailable",
          code: intelErr?.code || "database_failure",
          noData: false,
          empty: false,
        });
      }
    } catch (err: any) {
      setError(err?.message || "Failed to load AI control data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  if (!isSuperAdmin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">Super Admin access required.</p>
        <Link href="/admin/more" className="mt-3 inline-block text-sm font-semibold text-primary">Back</Link>
      </div>
    );
  }

  const usage = control?.usage || {};
  const provider = control?.providerStatus || {};

  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-4" data-testid="admin-ai-control">
      <Link href="/admin/more" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        {t("adminNav.more", { defaultValue: "More" })}
      </Link>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Flexa Control</p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-black tracking-tight">
            <Brain className="h-6 w-6 text-[hsl(152,45%,36%)]" />
            AI Control Center
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Live provider status, recorded usage, and search intelligence. No mock stats.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </div>

      {error && (
        <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {loading && !control ? (
        <div className="mt-8 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <>
          <section className="mt-5 rounded-2xl border border-border bg-card p-4">
            <h2 className="flex items-center gap-2 text-sm font-bold"><Activity className="h-4 w-4" /> Provider</h2>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="Primary" value={String(provider.primaryProvider ?? "—")} />
              <Stat label="Active model" value={String(provider.activeModel ?? "—")} />
              <Stat label="Gemini key" value={provider.geminiKeyPresent ? "present" : "missing"} />
              <Stat label="Gemini model" value={String(provider.geminiModel ?? "—")} />
              <Stat label="Master enabled" value={String(provider.masterEnabled ?? "—")} />
              <Stat label="Preferred" value={String(provider.preferredProvider ?? "—")} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    const r = await apiFetch<any>("/api/admin/ai/ping", { method: "POST", body: "{}" });
                    setPing(r);
                  } catch (err: any) {
                    setPing({ ok: false, error: err?.message });
                  }
                }}
              >
                Test Gemini connectivity
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await apiFetch("/api/admin/ai/control", {
                      method: "PATCH",
                      body: JSON.stringify({ aiEnabled: false, notes: "Disabled from AI Control Center" }),
                    });
                    await load();
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Disable AI (DB override)
              </Button>
              <Button
                size="sm"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await apiFetch("/api/admin/ai/control", {
                      method: "PATCH",
                      body: JSON.stringify({ aiEnabled: true, notes: "Enabled from AI Control Center" }),
                    });
                    await load();
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Enable AI (DB override)
              </Button>
            </div>
            {ping && (
              <p className="mt-2 text-xs text-muted-foreground">
                Ping: {ping.ok ? `ok (${ping.latencyMs}ms) model=${ping.model}` : `failed — ${ping.error}`}
              </p>
            )}
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-card p-4">
            <h2 className="text-sm font-bold">Usage (recorded)</h2>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="Total requests" value={usage.totalRequests as number} />
              <Stat label="Successful" value={usage.successfulRequests as number} />
              <Stat label="Failed" value={usage.failedRequests as number} />
              <Stat label="Image recognition" value={usage.imageRecognitionUsage as number} />
              <Stat label="Descriptions" value={usage.descriptionGenerationUsage as number} />
              <Stat label="Chatbot" value={usage.chatbotUsage as number} />
              <Stat label="Tokens" value={usage.tokenConsumption as number} />
              <Stat label="Est. cost USD" value={Number(usage.estimatedCostUsd || 0).toFixed(4)} />
              <Stat label="Today" value={usage.dailyUsage as number} />
              <Stat label="This month" value={usage.monthlyUsage as number} />
            </div>
          </section>

          <section className="mt-4 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Search className="h-4 w-4" /> Search Intelligence
            </h2>
            {intel?.error && (
              <p className="rounded-xl border border-amber-300/50 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                {intel.error}{intel.code ? ` (${intel.code})` : ""}. This is a service failure, not an empty search dataset.
              </p>
            )}
            {intel?.noData && !intel?.error && (
              <p className="text-xs text-muted-foreground">No search analytics recorded for this window.</p>
            )}
            {intel?.note && <p className="text-xs text-muted-foreground">{intel.note}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <ListBlock title="Most searched products" rows={intel?.mostSearchedProducts} />
              <ListBlock title="Most searched services" rows={intel?.mostSearchedServices} />
              <ListBlock title="Most searched auto parts" rows={intel?.mostSearchedAutoParts} />
              <ListBlock title="Searches without results" rows={intel?.searchesWithoutResults} />
              <ListBlock title="Demand by country" rows={intel?.searchDemandByCountry} />
              <ListBlock title="Trending (7 days)" rows={intel?.trendingSearches} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
