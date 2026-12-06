import { useEffect, useState } from "react";
import { Link, useRoute } from "wouter";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleOrder,
  fetchWholesaleOrders,
  formatMoney,
  patchWholesaleOrderStatus,
} from "@/lib/wholesaleApi";

function OrdersList({ role }: { role: "buyer" | "seller" }) {
  const [orders, setOrders] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchWholesaleOrders(role)
      .then(setOrders)
      .catch((e) => setError(e?.message || "Failed"));
  }, [role]);

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-red-600">{error}</p>}
      {orders.map((o) => (
        <Link
          key={o.id}
          href={`/wholesale/orders/${o.id}`}
          className="flex items-center justify-between rounded-xl border border-border/70 bg-white px-4 py-3 text-sm dark:bg-[hsl(152,16%,12%)]"
        >
          <div>
            <p className="font-semibold">{o.publicRef}</p>
            <p className="text-xs text-muted-foreground">{o.status}</p>
          </div>
          <p className="font-bold">{formatMoney(o.total, o.currency)}</p>
        </Link>
      ))}
      {orders.length === 0 && !error && <p className="text-sm text-muted-foreground">No orders yet.</p>}
    </div>
  );
}

export function WholesaleOrdersHub() {
  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell title="Wholesale orders" subtitle="Buyer and seller order dashboards">
        <div className="grid gap-6 lg:grid-cols-2">
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide">Buyer</h2>
            <OrdersList role="buyer" />
          </section>
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide">Seller</h2>
            <OrdersList role="seller" />
          </section>
        </div>
      </WholesaleShell>
    </WholesalePageGate>
  );
}

export default function WholesaleOrderDetail() {
  const [, params] = useRoute("/wholesale/orders/:id");
  const id = Number(params?.id);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!Number.isFinite(id)) return;
    try {
      setData(await fetchWholesaleOrder(id));
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Not found");
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  const order = data?.order;

  const setStatus = async (status: string) => {
    setBusy(true);
    try {
      await patchWholesaleOrderStatus(id, { status });
      await load();
    } catch (e: any) {
      setError(e?.message || "Update failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell title={order?.publicRef || "Order"} subtitle="Receipt, invoice, and status sync">
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        {!order ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
              <p className="text-sm font-semibold uppercase">{order.status}</p>
              <p className="mt-2 text-2xl font-extrabold">{formatMoney(order.total, order.currency)}</p>
              {order.trackingRef && <p className="mt-2 text-sm">Tracking: {order.trackingRef}</p>}
              <pre className="mt-4 overflow-auto rounded-lg bg-muted/50 p-3 text-xs">
                {JSON.stringify(order.invoice || order.receipt, null, 2)}
              </pre>
            </div>
            <div className="flex flex-wrap gap-2">
              {["processing", "ready_for_shipment", "shipped", "delivered", "cancelled", "disputed"].map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={busy}
                  onClick={() => void setStatus(s)}
                  className="h-10 rounded-xl border px-3 text-xs font-bold capitalize"
                >
                  {s.replaceAll("_", " ")}
                </button>
              ))}
            </div>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {(data.events || []).map((e: any) => (
                <li key={e.id}>
                  {e.fromStatus || "—"} → {e.toStatus}: {e.note} · {new Date(e.createdAt).toLocaleString()}
                </li>
              ))}
            </ul>
            <Link href="/wholesale/orders" className="text-sm font-semibold underline">All orders</Link>
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
