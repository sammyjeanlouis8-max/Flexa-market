import { useEffect, useState } from "react";
import { Link } from "wouter";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  createWholesaleQuotation,
  duplicateWholesaleQuotation,
  fetchWholesaleProducts,
  fetchWholesaleQuotations,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

type LineDraft = {
  key: string;
  productId: string;
  qty: string;
  unitPrice: string;
};

function emptyLine(): LineDraft {
  return { key: `${Date.now()}-${Math.random()}`, productId: "", qty: "10", unitPrice: "" };
}

export default function WholesaleSellerQuotations() {
  const [rows, setRows] = useState<any[]>([]);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [buyerId, setBuyerId] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([emptyLine()]);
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

  const updateLine = (key: string, patch: Partial<LineDraft>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const onCreate = async (send: boolean) => {
    setBusy(true);
    try {
      const items = lines.map((l) => {
        const pid = Number(l.productId);
        const product = products.find((p) => p.id === pid);
        return {
          productId: pid,
          quantity: Number(l.qty) || 1,
          unitPrice: Number(l.unitPrice) || product?.unitPrice || 0,
          minOrderQty: product?.minOrderQty || 1,
          title: product?.title,
          imageUrl: product?.images?.[0],
        };
      });
      if (!items.length || items.some((i) => !i.productId)) {
        throw new Error("Add at least one valid product line");
      }
      const quotation = await createWholesaleQuotation({
        buyerId: Number(buyerId),
        send,
        discountType,
        discountValue: Number(discountValue) || 0,
        shippingCost: Number(shippingCost) || 0,
        taxPercent: Number(taxPercent) || 0,
        expiresAt: expiresAt || undefined,
        commercialTerms,
        items,
      });
      await load();
      if (quotation?.id) window.location.href = `/wholesale/quotes/${quotation.id}`;
    } catch (e: any) {
      setError(e?.message || "Could not create quotation");
    } finally {
      setBusy(false);
    }
  };

  const onDuplicate = async (id: number) => {
    setBusy(true);
    try {
      const quotation = await duplicateWholesaleQuotation(id);
      await load();
      if (quotation?.id) window.location.href = `/wholesale/quotes/${quotation.id}`;
    } catch (e: any) {
      setError(e?.message || "Could not duplicate");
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

        <div className="mb-6 space-y-3 rounded-2xl border border-border/70 bg-white p-4 dark:bg-[hsl(152,16%,12%)]">
          <label className="block text-sm">
            Buyer user ID
            <input className="mt-1 h-10 w-full rounded-lg border px-3" value={buyerId} onChange={(e) => setBuyerId(e.target.value)} />
          </label>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Product lines</p>
              <button
                type="button"
                className="text-sm font-bold text-[hsl(152,45%,32%)]"
                onClick={() => setLines((prev) => [...prev, emptyLine()])}
              >
                + Add product
              </button>
            </div>
            {lines.map((line, idx) => (
              <div key={line.key} className="grid gap-2 rounded-xl border border-border/60 p-3 md:grid-cols-4">
                <label className="text-xs md:col-span-2">
                  Product {idx + 1}
                  <select
                    className="mt-1 h-10 w-full rounded-lg border px-3 text-sm"
                    value={line.productId}
                    onChange={(e) => {
                      const p = products.find((x) => x.id === Number(e.target.value));
                      updateLine(line.key, {
                        productId: e.target.value,
                        unitPrice: p ? String(p.unitPrice) : line.unitPrice,
                      });
                    }}
                  >
                    <option value="">Select product</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  Qty
                  <input className="mt-1 h-10 w-full rounded-lg border px-3" value={line.qty} onChange={(e) => updateLine(line.key, { qty: e.target.value })} />
                </label>
                <label className="text-xs">
                  Unit price
                  <div className="mt-1 flex gap-2">
                    <input className="h-10 w-full rounded-lg border px-3" value={line.unitPrice} onChange={(e) => updateLine(line.key, { unitPrice: e.target.value })} />
                    {lines.length > 1 && (
                      <button type="button" className="text-xs font-bold text-red-600" onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}>
                        Remove
                      </button>
                    )}
                  </div>
                </label>
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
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
          </div>

          <div className="flex gap-2">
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
            <div
              key={q.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-white px-4 py-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            >
              <Link href={`/wholesale/quotes/${q.id}`} className="min-w-0 flex-1">
                <p className="font-semibold">{q.publicRef}</p>
                <p className="text-xs text-muted-foreground">{q.status} · v{q.version} · {q.items?.length || 0} lines</p>
              </Link>
              <p className="font-bold">{formatMoney(q.total, q.currency)}</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onDuplicate(q.id)}
                className="h-9 rounded-lg border px-3 text-xs font-bold"
              >
                Duplicate
              </button>
            </div>
          ))}
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No quotations yet.</p>}
        </div>
      </WholesaleShell>
    </WholesalePageGate>
  );
}
