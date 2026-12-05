import { useEffect, useState } from "react";
import { Link } from "wouter";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  createWholesaleQuotation,
  fetchWholesaleProducts,
  fetchWholesaleQuotations,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

export default function WholesaleSellerQuotations() {
  const [rows, setRows] = useState<any[]>([]);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [buyerId, setBuyerId] = useState("");
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("10");
  const [unitPrice, setUnitPrice] = useState("");
  const [discountType, setDiscountType] = useState<"none" | "percent" | "fixed">("none");
  const [discountValue, setDiscountValue] = useState("0");
  const [shippingCost, setShippingCost] = useState("0");
  const [taxPercent, setTaxPercent] = useState("0");
  const [expiresAt, setExpiresAt] = useState("");
  const [commercialTerms, setCommercialTerms] = useState("Payment due upon acceptance. Lead time confirmed in chat.");

  const load = async () => {
    try {
      setRows(await fetchWholesaleQuotations("seller"));
      setProducts(await fetchWholesaleProducts({ mine: true, status: "active", limit: 100 }));
      setError(null);
    } catch (e: any) {
      setError(e?.message || "Failed to load");
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const onCreate = async (send: boolean) => {
    setBusy(true);
    try {
      const pid = Number(productId);
      const product = products.find((p) => p.id === pid);
      const quotation = await createWholesaleQuotation({
        buyerId: Number(buyerId),
        send,
        discountType,
        discountValue: Number(discountValue) || 0,
        shippingCost: Number(shippingCost) || 0,
        taxPercent: Number(taxPercent) || 0,
        expiresAt: expiresAt || undefined,
        commercialTerms,
        items: [
          {
            productId: pid,
            quantity: Number(qty) || 1,
            unitPrice: Number(unitPrice) || product?.unitPrice || 0,
            minOrderQty: product?.minOrderQty || 1,
            title: product?.title,
            imageUrl: product?.images?.[0],
          },
        ],
      });
      await load();
      if (quotation?.id) window.location.href = `/wholesale/quotes/${quotation.id}`;
    } catch (e: any) {
      setError(e?.message || "Could not create quotation");
    } finally {
      setBusy(false);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title="Quotation management"
        subtitle="Create, discount, preview, send, and track B2B quotations"
      >
        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        <div className="mb-6 grid gap-3 rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)] md:grid-cols-2">
          <label className="text-sm">
            Buyer user ID
            <input className="mt-1 h-10 w-full rounded-lg border px-3" value={buyerId} onChange={(e) => setBuyerId(e.target.value)} />
          </label>
          <label className="text-sm">
            Product
            <select
              className="mt-1 h-10 w-full rounded-lg border px-3"
              value={productId}
              onChange={(e) => {
                setProductId(e.target.value);
                const p = products.find((x) => x.id === Number(e.target.value));
                if (p) setUnitPrice(String(p.unitPrice));
              }}
            >
              <option value="">Select product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Quantity
            <input className="mt-1 h-10 w-full rounded-lg border px-3" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label className="text-sm">
            Unit price
            <input className="mt-1 h-10 w-full rounded-lg border px-3" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
          </label>
          <label className="text-sm">
            Discount type
            <select className="mt-1 h-10 w-full rounded-lg border px-3" value={discountType} onChange={(e) => setDiscountType(e.target.value as any)}>
              <option value="none">None</option>
              <option value="percent">Percent</option>
              <option value="fixed">Fixed amount</option>
            </select>
          </label>
          <label className="text-sm">
            Discount value
            <input className="mt-1 h-10 w-full rounded-lg border px-3" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
          </label>
          <label className="text-sm">
            Shipping
            <input className="mt-1 h-10 w-full rounded-lg border px-3" value={shippingCost} onChange={(e) => setShippingCost(e.target.value)} />
          </label>
          <label className="text-sm">
            Tax %
            <input className="mt-1 h-10 w-full rounded-lg border px-3" value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} />
          </label>
          <label className="text-sm md:col-span-2">
            Expiration
            <input type="datetime-local" className="mt-1 h-10 w-full rounded-lg border px-3" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </label>
          <label className="text-sm md:col-span-2">
            Commercial terms
            <textarea className="mt-1 min-h-20 w-full rounded-lg border px-3 py-2" value={commercialTerms} onChange={(e) => setCommercialTerms(e.target.value)} />
          </label>
          <div className="flex gap-2 md:col-span-2">
            <button type="button" disabled={busy} onClick={() => void onCreate(false)} className="h-11 rounded-xl border px-4 text-sm font-bold">
              Save draft
            </button>
            <button type="button" disabled={busy} onClick={() => void onCreate(true)} className="h-11 rounded-xl bg-[hsl(152,55%,28%)] px-4 text-sm font-bold text-white">
              Preview & send to chat
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {rows.map((q) => (
            <Link
              key={q.id}
              href={`/wholesale/quotes/${q.id}`}
              className="flex items-center justify-between rounded-xl border border-border/70 bg-white px-4 py-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            >
              <div>
                <p className="font-semibold">{q.publicRef}</p>
                <p className="text-xs text-muted-foreground">{q.status} · v{q.version}</p>
              </div>
              <p className="font-bold">{formatMoney(q.total, q.currency)}</p>
            </Link>
          ))}
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No quotations yet.</p>}
        </div>
      </WholesaleShell>
    </WholesalePageGate>
  );
}
