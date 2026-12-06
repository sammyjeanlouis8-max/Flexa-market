import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, RefreshCw, Truck } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";

type DeliveryRow = {
  id: number;
  status: string;
  country?: string | null;
  city?: string | null;
  buyerId?: number | null;
  driverId?: number | null;
  totalAmount?: number | null;
  currency?: string | null;
  updatedAt?: string | null;
};

type Payload = {
  generatedAt: string;
  counts: { waiting: number; inProgress: number; shown: number };
  deliveries: DeliveryRow[];
};

export default function AdminDeliveryLive() {
  const { token } = useAuth();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<Payload>("/api/admin/delivery/live?limit=60");
      setData(res);
    } catch (e: any) {
      setError(e?.message || "Failed to load live deliveries");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(id);
  }, [load]);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6" data-testid="admin-delivery-live">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link href="/admin/deliveries" className="mb-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" /> Deliveries
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <Truck className="h-5 w-5 text-orange-500" /> Livrezon live ops
          </h1>
          <p className="text-sm text-muted-foreground">Active Haiti / market deliveries — auto-refresh 20s.</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-1 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error ? <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}

      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Waiting</p>
              <p className="text-2xl font-black">{data.counts.waiting}</p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">In progress</p>
              <p className="text-2xl font-black">{data.counts.inProgress}</p>
            </div>
            <div className="rounded-2xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">Shown</p>
              <p className="text-2xl font-black">{data.counts.shown}</p>
            </div>
          </div>
          <ul className="space-y-2">
            {data.deliveries.map((d) => (
              <li key={d.id} className="rounded-2xl border bg-card px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">#{d.id} · {d.status}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.updatedAt ? new Date(d.updatedAt).toLocaleString() : "—"}
                  </p>
                </div>
                <p className="text-sm text-muted-foreground">
                  {[d.city, d.country].filter(Boolean).join(", ") || "—"}
                  {d.totalAmount != null ? ` · ${d.totalAmount} ${d.currency || ""}` : ""}
                  {d.driverId ? ` · driver #${d.driverId}` : " · no driver"}
                </p>
              </li>
            ))}
          </ul>
          {!data.deliveries.length ? <p className="text-sm text-muted-foreground">No active deliveries.</p> : null}
        </>
      ) : null}
    </div>
  );
}
