import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Download, RefreshCw, Wallet } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

type Bucket = {
  paymentMethod: string;
  paymentStatus: string;
  currency: string;
  count: number;
  amountSum: number;
};

type Payload = {
  days: number;
  since: string;
  generatedAt: string;
  note?: string;
  buckets: Bucket[];
  pendingEscrowReleases: number;
};

export default function AdminFinanceReconciliation() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<Payload>(`/api/admin/finance/reconciliation?days=${days}`);
      setData(res);
    } catch (e: any) {
      setError(e?.message || "Failed to load reconciliation");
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
      const res = await fetch(`/api/admin/finance/export.csv?days=${days}&limit=5000`, {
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
      a.download = `flexa-finance-${days}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "CSV downloaded" });
    } catch (e: any) {
      toast({ title: "Export failed", description: e?.message || "Try again", variant: "destructive" });
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6" data-testid="admin-finance-reconciliation">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/admin" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Command Center
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Wallet className="h-5 w-5 text-[var(--flexa-green)]" /> Finance reconciliation
          </h1>
          <p className="text-sm text-muted-foreground">
            Transaction buckets by method/status/currency. Native amounts only — no FX.
          </p>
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

      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Window</p>
              <p className="font-bold">{data.days} days</p>
              <p className="text-xs text-muted-foreground">Since {new Date(data.since).toLocaleString()}</p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Pending escrow releases</p>
              <p className="text-2xl font-black tabular-nums">{data.pendingEscrowReleases}</p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Buckets</p>
              <p className="text-2xl font-black tabular-nums">{data.buckets.length}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="min-w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Currency</th>
                  <th className="px-3 py-2 text-right">Count</th>
                  <th className="px-3 py-2 text-right">Sum</th>
                </tr>
              </thead>
              <tbody>
                {data.buckets.map((b, i) => (
                  <tr key={`${b.paymentMethod}-${b.paymentStatus}-${b.currency}-${i}`} className="border-b last:border-0">
                    <td className="px-3 py-2 font-medium">{b.paymentMethod || "—"}</td>
                    <td className="px-3 py-2">{b.paymentStatus || "—"}</td>
                    <td className="px-3 py-2">{b.currency || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{b.count}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{b.amountSum.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.note ? <p className="text-xs text-muted-foreground">{data.note}</p> : null}
        </>
      ) : null}
    </div>
  );
}
