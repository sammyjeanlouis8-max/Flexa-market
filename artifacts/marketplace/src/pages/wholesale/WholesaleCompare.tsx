import { useEffect, useState } from "react";
import { Link } from "wouter";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleProduct, formatMoney, type WholesaleProduct } from "@/lib/wholesaleApi";

const COMPARE_KEY = "flexa_wholesale_compare_v1";

function readCompareIds(): number[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(COMPARE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map(Number).filter((id) => id > 0).slice(0, 4) : [];
  } catch {
    return [];
  }
}

export default function WholesaleCompare() {
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const ids = readCompareIds();
    const rows: WholesaleProduct[] = [];
    for (const id of ids) {
      try {
        rows.push(await fetchWholesaleProduct(id));
      } catch {
        /* Skip products that are no longer visible. */
      }
    }
    setProducts(rows);
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, []);

  const remove = (id: number) => {
    const next = readCompareIds().filter((item) => item !== id);
    localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
    setProducts((prev) => prev.filter((item) => item.id !== id));
  };

  return (
    <WholesalePageGate>
      <WholesaleShell title="Compare products" subtitle="Up to 4 products side by side">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : products.length === 0 ? (
          <WholesaleEmpty
            title="No products to compare"
            body="Add products to compare from a product detail page."
            action={
              <Link href="/wholesale" className="text-sm font-semibold underline">
                Back to catalog
              </Link>
            }
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {products.map((product) => (
              <div key={product.id} className="rounded-2xl border border-border bg-white p-4">
                <Link href={`/wholesale/products/${product.id}`} className="font-extrabold">
                  {product.title}
                </Link>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatMoney(product.unitPrice, product.currency)} · MOQ {product.minOrderQty}
                </p>
                <p className="text-sm text-muted-foreground">
                  {[product.city, product.country].filter(Boolean).join(", ") || "—"}
                </p>
                <button
                  type="button"
                  className="mt-2 text-sm font-bold text-red-700"
                  onClick={() => remove(product.id)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
