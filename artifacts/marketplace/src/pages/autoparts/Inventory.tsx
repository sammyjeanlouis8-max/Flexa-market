import { useEffect, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { AutopartsPageGate } from "@/components/autoparts/AutopartsPageGate";
import { AutopartsEmpty, AutopartsShell } from "@/components/autoparts/AutopartsShell";
import {
  fetchAutopartsListings,
  formatAutopartsPrice,
  type AutopartsListing,
} from "@/lib/autopartsApi";

export default function AutopartsInventoryPage() {
  const { t } = useTranslation();
  const search = useSearch();
  const storeId = useMemo(() => {
    const id = new URLSearchParams(search).get("storeId");
    return id ? Number(id) : undefined;
  }, [search]);
  const [listings, setListings] = useState<AutopartsListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchAutopartsListings({ storeId, limit: 100 })
      .then((rows) => {
        if (!cancelled) {
          setListings(rows);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setListings([]);
          setError(e.message || "Error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storeId]);

  return (
    <AutopartsPageGate requireAuth>
      <AutopartsShell
        title={t("autoparts.inventory", { defaultValue: "Inventaire" })}
        subtitle={t("autoparts.inventorySub", { defaultValue: "Produits de votre boutique." })}
        actions={
          storeId ? (
            <Link
              href={`/autoparts/merchant/add-product?storeId=${storeId}`}
              className="rounded-full bg-white px-3 py-1.5 text-[11px] font-bold text-[hsl(152,45%,28%)]"
            >
              + {t("autoparts.addProduct", { defaultValue: "Ajouter" })}
            </Link>
          ) : null
        }
      >
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading", { defaultValue: "Loading…" })}</p>
        ) : error ? (
          <AutopartsEmpty title={t("autoparts.loadError", { defaultValue: "Could not load" })} body={error} />
        ) : listings.length === 0 ? (
          <AutopartsEmpty
            title={t("autoparts.emptyInventoryTitle", { defaultValue: "Inventaire vide" })}
            body={t("autoparts.emptyInventoryBody", {
              defaultValue: "Ajoutez votre première pièce pour commencer.",
            })}
          />
        ) : (
          <div className="space-y-2">
            {listings.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[hsl(152,20%,88%)] bg-white p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatAutopartsPrice(item.price, item.currency)} · stock {item.stockQuantity ?? "—"} ·{" "}
                    {item.status}
                  </p>
                </div>
                <Link
                  href={`/autoparts/merchant/edit-product/${item.id}`}
                  className="shrink-0 text-xs font-bold text-[hsl(152,45%,35%)]"
                >
                  {t("common.edit", { defaultValue: "Edit" })}
                </Link>
              </div>
            ))}
          </div>
        )}
      </AutopartsShell>
    </AutopartsPageGate>
  );
}
