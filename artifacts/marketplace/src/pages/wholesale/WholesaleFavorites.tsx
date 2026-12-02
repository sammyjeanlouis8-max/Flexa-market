import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleListCard, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleFavorites, formatMoney, type WholesaleProduct } from "@/lib/wholesaleApi";
import { useAuth } from "@/contexts/auth";

export default function WholesaleFavorites() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchWholesaleFavorites({ country: user?.country || undefined, limit: 40 })
      .then((rows) => {
        if (!cancelled) {
          setProducts(rows);
          setError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setProducts([]);
          setError(err.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.country]);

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
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.favoritesEmpty", { defaultValue: "No saved products" })}
            body={t("wholesale.favoritesEmptyBody", {
              defaultValue: "Save bulk listings while you browse.",
            })}
            action={
              <Link href="/wholesale" className="text-sm font-semibold underline">
                Catalog
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {products.map((p) => (
              <WholesaleListCard
                key={p.id}
                href={`/wholesale/products/${p.id}`}
                title={p.title}
                meta={[formatMoney(p.unitPrice, p.currency), p.city || p.country].filter(Boolean).join(" · ")}
                badge="Saved"
              />
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
