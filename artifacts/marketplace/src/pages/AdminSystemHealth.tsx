import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { Activity, AlertTriangle, ArrowLeft, CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";

type HealthPayload = {
  status: "ok" | "degraded" | "critical";
  generatedAt: string;
  onlineUsers?: number;
  activeSockets?: number;
  queues?: { openReports: number; pendingBoosts: number; openAppeals: number };
  emergency?: {
    freezeBoosts: boolean;
    freezePayouts: boolean;
    freezeNewListings: boolean;
    freezeLogins: boolean;
    maintenanceMessage: string;
  } | null;
  checks: Array<{ id: string; label: string; ok: boolean; latencyMs?: number | null; detail?: string }>;
};

export default function AdminSystemHealth() {
  const { token } = useAuth();
  const [data, setData] = useState<HealthPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<HealthPayload>("/api/admin/system-health");
      setData(res);
    } catch (e: any) {
      setError(e?.message || "Failed to load system health");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(id);
  }, [load]);

  const statusColor =
    data?.status === "ok" ? "text-emerald-600" : data?.status === "degraded" ? "text-amber-600" : "text-red-600";

  return (
    <>
      <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/admin" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Command Center
            </Link>
            <h1 className="text-xl font-bold tracking-tight">System Health</h1>
            <p className="text-sm text-muted-foreground">Database, providers, queues, and emergency state.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

        {data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Status</p>
                <p className={`mt-1 text-2xl font-black uppercase ${statusColor}`}>{data.status}</p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Online users</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{data.onlineUsers ?? "—"}</p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Sockets</p>
                <p className="mt-1 text-2xl font-bold tabular-nums">{data.activeSockets ?? "—"}</p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-[11px] font-semibold uppercase text-muted-foreground">Generated</p>
                <p className="mt-1 text-sm font-medium">{new Date(data.generatedAt).toLocaleString()}</p>
              </div>
            </div>

            <section className="rounded-2xl border bg-card p-4">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
                <Activity className="h-4 w-4 text-[var(--flexa-green)]" /> Provider checks
              </h2>
              <ul className="space-y-2">
                {data.checks.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm">
                    <div className="flex items-center gap-2">
                      {c.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <XCircle className="h-4 w-4 text-red-600" />}
                      <span className="font-medium">{c.label}</span>
                    </div>
                    <span className="text-muted-foreground">
                      {c.detail || (c.latencyMs != null ? `${c.latencyMs} ms` : c.ok ? "ok" : "down")}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Open reports</p>
                <p className="text-xl font-bold">{data.queues?.openReports ?? 0}</p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Pending boosts</p>
                <p className="text-xl font-bold">{data.queues?.pendingBoosts ?? 0}</p>
              </div>
              <div className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">Open appeals</p>
                <p className="text-xl font-bold">{data.queues?.openAppeals ?? 0}</p>
              </div>
            </section>

            {data.emergency && (data.emergency.freezeBoosts || data.emergency.freezePayouts || data.emergency.freezeNewListings || data.emergency.freezeLogins) ? (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-bold">Emergency controls active</p>
                  <p className="text-amber-800">{data.emergency.maintenanceMessage || "One or more kill-switches are on."}</p>
                  <Link href="/admin/emergency" className="mt-1 inline-block font-semibold underline">Open Emergency Center</Link>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}
