import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleInventory,
  patchWholesaleInventoryStock,
  type WholesaleInventoryRow,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";

export default function WholesaleSellerInventory() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WholesaleInventoryRow[]>([]);
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState<number | "">("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    return fetchWholesaleInventory(warehouseId === "" ? undefined : warehouseId)
      .then((data) => {
        setRows(data.inventory);
        setWarehouses(data.warehouses);
        const next: Record<number, string> = {};
        for (const r of data.inventory) next[r.id] = String(r.stockQuantity);
        setDrafts(next);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, [warehouseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (row: WholesaleInventoryRow) => {
    const qty = Math.max(0, Math.floor(Number(drafts[row.id]) || 0));
    setBusyId(row.id);
    setError(null);
    try {
      await patchWholesaleInventoryStock(row.id, qty);
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, stockQuantity: qty } : r)));
    } catch (err: any) {
      setError(err?.message || "Could not update stock");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.inventoryTitle", { defaultValue: "Inventory" })}
        subtitle={t("wholesale.inventorySubtitle", {
          defaultValue: "Package stock by verified depot — chat-only sales.",
        })}
      >
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <select
            value={warehouseId === "" ? "" : String(warehouseId)}
            onChange={(e) => setWarehouseId(e.target.value ? Number(e.target.value) : "")}
            className="h-10 rounded-xl border border-border bg-white px-3 text-sm"
            data-testid="wholesale-inventory-warehouse-filter"
          >
            <option value="">{t("wholesale.allDepots", { defaultValue: "All depots" })}</option>
            {warehouses.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name} · {w.city}
              </option>
            ))}
          </select>
          <Link href="/wholesale/seller" className="text-xs font-semibold underline">
            Seller hub
          </Link>
        </div>

        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}

        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.inventoryEmpty", { defaultValue: "No inventory rows" })}
            body={t("wholesale.inventoryEmptyBody", {
              defaultValue: "Publish a product to a verified warehouse to manage package stock here.",
            })}
          />
        ) : (
          <div className="space-y-2" data-testid="wholesale-inventory-list">
            {rows.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/70 bg-white p-3 dark:bg-[hsl(152,16%,12%)]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{r.productTitle}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.warehouseName} · {r.warehouseCountry}
                    {r.sku ? ` · SKU ${r.sku}` : ""} · {r.productStatus}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  value={drafts[r.id] ?? String(r.stockQuantity)}
                  onChange={(e) => setDrafts((d) => ({ ...d, [r.id]: e.target.value }))}
                  className="h-10 w-24 rounded-xl border border-border px-2 text-sm"
                  data-testid={`wholesale-inventory-stock-${r.id}`}
                />
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => void save(r)}
                  className="rounded-xl bg-[hsl(152,55%,28%)] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {busyId === r.id ? "…" : t("wholesale.save", { defaultValue: "Save" })}
                </button>
                <Link
                  href={`/wholesale/seller/products/${r.productId}/edit`}
                  className="text-xs font-semibold underline"
                >
                  Edit
                </Link>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
