import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { WholesaleProductCard } from "@/components/wholesale/WholesaleProductCard";
import { useAuth } from "@/contexts/auth";
import {
  fetchWholesaleFavorites,
  removeWholesaleFavorite,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";

export default function WholesaleFavorites() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const country = user?.country || "";

  const load = useCallback(() => {
    if (!country) {
      setProducts([]);
      setError(
        t("wholesale.favoritesNeedCountry", {
          defaultValue: "Set your profile country to sync saved wholesale products.",
        }),
      );
      setLoading(false);
      return Promise.resolve();
    }
    setLoading(true);
    setError(null);
    return fetchWholesaleFavorites({ country, limit: 60 })
      .then((rows) => setProducts(rows))
      .catch((err: Error) => {
        setProducts([]);
        setError(err.message);
      })
      .finally(() => setLoading(false));
  }, [country, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (productId: number) => {
    setBusyId(productId);
    try {
      await removeWholesaleFavorite(productId);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
    } catch (err: any) {
      setError(err?.message || "Could not remove");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.favoritesTitle", { defaultValue: "Saved wholesale" })}
        subtitle={t("wholesale.favoritesSubtitle", {
          defaultValue: "Products you saved to chat about later.",
        })}
      >
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-40 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.favoritesEmpty", { defaultValue: "No saved products" })}
            body={t("wholesale.favoritesEmptyBody", {
              defaultValue: "Save bulk listings while you browse — synced to your account.",
            })}
            action={
              <Link href="/wholesale" className="text-sm font-semibold underline">
                Catalog
              </Link>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="wholesale-favorites-list">
            {products.map((p) => (
              <div key={p.id} className="relative">
                <WholesaleProductCard product={p} />
                <button
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() => void remove(p.id)}
                  className="mt-2 w-full rounded-xl border border-border px-3 py-2 text-xs font-bold text-muted-foreground"
                  data-testid={`wholesale-favorite-remove-${p.id}`}
                >
                  {busyId === p.id ? "…" : t("wholesale.removeSaved", { defaultValue: "Remove" })}
                </button>
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
