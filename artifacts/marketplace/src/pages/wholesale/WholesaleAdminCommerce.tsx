import { useEffect, useState } from "react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { formatMoney } from "@/lib/wholesaleApi";

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function WholesaleAdminCommerce() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/wholesale/admin/commerce", { headers: authHeaders() });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Admin access required");
        setData(json);
      } catch (e: any) {
        setError(e?.message || "Failed");
      }
    })();
  }, []);

  return (
    <WholesalePageGate requireAuth requireAdmin>
      <WholesaleShell title="Admin commerce control" subtitle="Quotations, payments, orders, disputes">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {data && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Quotes", data.quotations?.total],
                ["Payments paid", data.payments?.paid],
                ["Orders", data.orders?.total],
                ["Open disputes", data.disputes?.open],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
                  <p className="text-xs uppercase text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-extrabold">{value ?? 0}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{data.auditNote}</p>
            <div className="rounded-xl border border-border/70 p-4">
              <h3 className="text-sm font-bold">Recent payments</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {(data.recentPayments || []).map((p: any) => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <span>{p.publicRef} · {p.status} · {p.method || "—"}</span>
                    <span className="font-semibold">{formatMoney(p.amount, p.currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
