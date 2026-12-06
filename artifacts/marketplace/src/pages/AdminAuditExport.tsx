import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Download, RefreshCw, ScrollText } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

type LogRow = {
  id: number;
  adminName?: string;
  action: string;
  targetType?: string | null;
  targetId?: number | null;
  details?: string | null;
  createdAt: string;
};

export default function AdminAuditExport() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<LogRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
      const res = await apiFetch<LogRow[]>(`/api/admin/logs?since=${encodeURIComponent(since)}`);
      setRows(Array.isArray(res) ? res.slice(0, 200) : []);
    } catch (e: any) {
      setError(e?.message || "Failed to load audit logs");
    } finally {
      setLoading(false);
    }
  }, [token, days]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async () => {
    try {
      const tokenLocal = localStorage.getItem("flexamarket_token");
      const res = await fetch(`/api/admin/logs/export.csv?days=${days}`, {
        headers: tokenLocal ? { Authorization: `Bearer ${tokenLocal}` } : {},
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `flexa-admin-audit-${days}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Audit CSV downloaded" });
    } catch (e: any) {
      toast({ title: "Export failed", description: e?.message || "Try again", variant: "destructive" });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6" data-testid="admin-audit-export">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin/security" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Security
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <ScrollText className="h-5 w-5 text-slate-600" /> Audit export
          </h1>
          <p className="text-sm text-muted-foreground">Staff action trail with CSV download for compliance reviews.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {[7, 30, 90].map((d) => (
            <Button key={d} size="sm" variant={days === d ? "default" : "outline"} onClick={() => setDays(d)}>
              {d}d
            </Button>
          ))}
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={() => void exportCsv()}>
            <Download className="mr-1 h-3.5 w-3.5" />
            CSV
          </Button>
        </div>
      </div>

      {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-2xl border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold">{r.action}</p>
              <p className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</p>
            </div>
            <p className="text-sm text-muted-foreground">
              {r.adminName || "—"}
              {r.targetType ? ` · ${r.targetType}` : ""}
              {r.targetId != null ? ` #${r.targetId}` : ""}
            </p>
            {r.details ? <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{r.details}</p> : null}
          </li>
        ))}
      </ul>
      {!loading && !rows.length ? <p className="text-sm text-muted-foreground">No audit rows in this window.</p> : null}
    </div>
  );
}
