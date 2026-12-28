import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import {
  fetchWholesaleProducts,
  updateWholesaleProduct,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

export default function WholesaleSellerBoost() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await fetchWholesaleProducts({ mine: true, status: "active", limit: 50 }));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load products");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (p: WholesaleProduct, featured: boolean) => {
    setBusyId(p.id);
    setError(null);
    try {
      await updateWholesaleProduct(p.id, { featured });
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not update boost");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.boostTitle", { defaultValue: "Boost listing" })}
        subtitle={t("wholesale.boostSubtitle", {
          defaultValue: "Feature active products in your country catalog",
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
              <div key={i} className="h-14 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.boostEmptyTitle", { defaultValue: "No active boosts" })}
            body={t("wholesale.boostEmptyBody", {
              defaultValue: "Publish an active product to feature it in the catalog.",
            })}
            action={
              <Link href="/wholesale/seller?new=1" className="text-sm font-semibold underline">
                {t("wholesale.addProduct", { defaultValue: "Add Product" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-2xl border border-border/70 bg-white px-3 py-3 dark:bg-[hsl(152,16%,12%)]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{p.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.featured
                      ? t("wholesale.featured", { defaultValue: "Featured" })
                      : t("wholesale.notFeatured", { defaultValue: "Not featured" })}
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#005C40]"
                    checked={!!p.featured}
                    disabled={busyId === p.id}
                    onChange={(e) => void toggle(p, e.target.checked)}
                  />
                  {t("wholesale.boost", { defaultValue: "Boost" })}
                </label>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
