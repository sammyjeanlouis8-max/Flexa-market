import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleInventory,
  patchWholesaleInventoryStock,
  type WholesaleInventoryRow,
} from "@/lib/wholesaleApi";

export default function WholesaleSellerAvailability() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WholesaleInventoryRow[]>([]);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWholesaleInventory();
      setRows(data.inventory);
      const next: Record<number, string> = {};
      for (const r of data.inventory) next[r.id] = String(r.stockQuantity);
      setEdits(next);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load stock");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (id: number) => {
    setBusyId(id);
    setError(null);
    try {
      const qty = Math.max(0, Math.floor(Number(edits[id]) || 0));
      await patchWholesaleInventoryStock(id, qty);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not update stock");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.availabilityTitle", { defaultValue: "Availability" })}
        subtitle={t("wholesale.availabilitySubtitle", {
          defaultValue: "Per-warehouse inventory quantities",
        })}
      >
        {error && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.availabilityEmptyTitle", {
              defaultValue: "No availability alerts",
            })}
            body={t("wholesale.availabilityEmptyBody", {
              defaultValue: "Publish a product to a verified warehouse to manage stock here.",
            })}
            action={
              <Link href="/wholesale/seller/inventory" className="text-sm font-semibold underline">
                {t("wholesale.inventory", { defaultValue: "Inventory" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-3">
            {rows.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-border/70 bg-white p-3 dark:bg-[hsl(152,16%,12%)]"
              >
                <p className="truncate text-sm font-bold">{r.productTitle}</p>
                <p className="text-xs text-muted-foreground">
                  {r.warehouseName} · {r.warehouseCountry}
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    value={edits[r.id] ?? ""}
                    onChange={(e) =>
                      setEdits((prev) => ({ ...prev, [r.id]: e.target.value }))
                    }
                    inputMode="numeric"
                    className="h-10 flex-1 rounded-xl border border-border bg-white px-3 text-sm outline-none focus:border-[#005C40]"
                  />
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void save(r.id)}
                    className="h-10 rounded-xl bg-[#005C40] px-4 text-sm font-bold text-white disabled:opacity-60"
                  >
                    {t("wholesale.update", { defaultValue: "Update" })}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
