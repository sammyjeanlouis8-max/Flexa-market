import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleEmpty, WholesaleListCard, WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { fetchWholesaleProducts, formatMoney, type WholesaleProduct } from "@/lib/wholesaleApi";
import { useAuth } from "@/contexts/auth";

export default function WholesaleSearch() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [searched, setSearched] = useState(false);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const country = user?.country || "";

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setProducts([]);
      setSearched(false);
      setError(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setSearched(true);
      fetchWholesaleProducts({ q: term, country: country || undefined, limit: 40 })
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
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [q, country]);

  return (
    <WholesalePageGate>
      <WholesaleShell title={t("wholesale.searchTitle", { defaultValue: "Search wholesale" })}>
        <div className="relative mb-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("wholesale.searchPlaceholder", { defaultValue: "Search products…" })}
            className="h-11 w-full rounded-xl border border-border bg-white pl-9 pr-3 text-sm dark:bg-[hsl(152,16%,12%)]"
            data-testid="wholesale-search-page"
          />
        </div>
        {error ? (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        ) : null}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : !searched ? null : products.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.noSearchMatches", { defaultValue: "No matching products" })}
            body={t("wholesale.noSearchMatchesBody", {
              defaultValue: "Try another keyword. Results only include verified depot listings in your country.",
            })}
          />
        ) : (
          <>
            <p className="mb-2 text-xs text-muted-foreground">
              {products.length} results · chat only
            </p>
            <div className="space-y-2">
              {products.map((p) => (
                <WholesaleListCard
                  key={p.id}
                  href={`/wholesale/products/${p.id}`}
                  title={p.title}
                  meta={[formatMoney(p.unitPrice, p.currency), p.city || p.country].filter(Boolean).join(" · ")}
                  badge="Wholesale"
                />
              ))}
            </div>
          </>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
